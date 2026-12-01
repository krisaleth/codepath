import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3ServiceException } from '@aws-sdk/client-s3';
import { env } from '../../config/env.js';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { createR2Client } from '../../storage/r2.js';
import { normalizeUploadedImage } from '../../storage/uploaded-image.js';
import type { UserDocument } from '../../types/auth.types.js';

const storage = env.r2 && { client: createR2Client(env.r2), bucket: env.r2.bucket };
const users = db.collection('users');

function objectKey(userId: string, avatarId: string) {
  return `avatars/${userId}/${avatarId}.webp`;
}

function notFound() {
  return new AppError(404, 'AVATAR_NOT_FOUND', 'Tài khoản chưa có ảnh đại diện tải lên.');
}

function unavailable() {
  return new AppError(503, 'AVATAR_UNAVAILABLE', 'Kho ảnh đại diện hiện không khả dụng. Vui lòng thử lại.');
}

async function deleteAvatarObject(userId: string, avatarId?: string | null) {
  if (!storage || !avatarId) return;
  try {
    await storage.client.send(new DeleteObjectCommand({ Bucket: storage.bucket, Key: objectKey(userId, avatarId) }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
  } catch {
    console.error('Could not remove old profile avatar', { userId, avatarId });
  }
}

async function setAvatar(userId: string, avatarId: string | null) {
  const ref = users.doc(userId);
  const { user, previous } = await db.runTransaction(async (transaction) => {
    const current = (await transaction.get(ref)).data() as UserDocument | undefined;
    if (!current?.isActive) throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị vô hiệu hóa.');
    const changes = { avatarId, avatarUrl: null, updatedAt: Timestamp.now() };
    transaction.update(ref, changes);
    return { user: { ...current, ...changes }, previous: current.avatarId };
  });
  await deleteAvatarObject(userId, previous);
  return user;
}

export async function uploadAvatar(userId: string, input: unknown) {
  if (!Buffer.isBuffer(input) || !input.length) {
    throw new AppError(415, 'INVALID_AVATAR', 'Chọn ảnh JPG, PNG hoặc WebP hợp lệ.');
  }
  if (!storage) throw unavailable();
  let image: Buffer;
  try {
    image = await normalizeUploadedImage(input, 512);
  } catch {
    throw new AppError(415, 'INVALID_AVATAR', 'Chọn ảnh JPG, PNG hoặc WebP hợp lệ, tối đa 16 megapixel.');
  }
  const avatarId = randomUUID();
  try {
    await storage.client.send(new PutObjectCommand({ Bucket: storage.bucket, Key: objectKey(userId, avatarId),
      Body: image, ContentType: 'image/webp' }), { abortSignal: AbortSignal.timeout(10_000) });
  } catch {
    await deleteAvatarObject(userId, avatarId);
    throw unavailable();
  }
  try {
    return await setAvatar(userId, avatarId);
  } catch (error) {
    // A Firestore commit can succeed even if its response times out.
    const current = await users.doc(userId).get().catch(() => undefined);
    if (current && current.get('avatarId') !== avatarId) await deleteAvatarObject(userId, avatarId);
    throw error;
  }
}

export function removeAvatar(userId: string) {
  return setAvatar(userId, null);
}

export async function readAvatar(userId: string, avatarId?: string | null) {
  if (!avatarId) throw notFound();
  if (!storage) throw unavailable();
  try {
    const result = await storage.client.send(new GetObjectCommand({ Bucket: storage.bucket, Key: objectKey(userId, avatarId) }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
    if (!result.Body) throw notFound();
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) throw notFound();
    throw unavailable();
  }
}
