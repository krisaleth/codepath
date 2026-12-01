import { createHash } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3ServiceException } from '@aws-sdk/client-s3';
import { env } from '../../config/env.js';
import { db } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { createR2Client } from '../../storage/r2.js';
import { normalizeUploadedImage } from '../../storage/uploaded-image.js';
import type { UserResponse } from '../../types/auth.types.js';
import { learningAccess, learningLesson } from '../learning/learning-access.js';
import { courses, readOwnedCourse, requireEditable } from './course.service.js';

const client = env.r2 && createR2Client(env.r2);

function pathFor(courseId: string, assetId: string) {
  return `/api/v1/courses/${courseId}/lesson-images/${assetId}`;
}

function keyFor(courseId: string, assetId: string) {
  return `lesson-images/${courseId}/${assetId}.webp`;
}

function imageNotFound() {
  return new AppError(404, 'LESSON_IMAGE_NOT_FOUND', 'Không tìm thấy ảnh bài học.');
}

function storageUnavailable() {
  return new AppError(503, 'LESSON_IMAGES_UNAVAILABLE', 'Kho ảnh bài học hiện không khả dụng. Vui lòng thử lại.');
}

export async function uploadLessonImage(owner: string, courseId: string, input: unknown) {
  requireEditable(readOwnedCourse(await courses.doc(courseId).get(), owner));
  if (!Buffer.isBuffer(input) || !input.length) {
    throw new AppError(415, 'INVALID_LESSON_IMAGE', 'Chọn ảnh JPG, PNG hoặc WebP hợp lệ.');
  }
  if (!client || !env.r2) throw storageUnavailable();

  let image: Buffer;
  try {
    image = await normalizeUploadedImage(input, 1600);
  } catch {
    throw new AppError(415, 'INVALID_LESSON_IMAGE', 'Chọn ảnh JPG, PNG hoặc WebP hợp lệ, tối đa 16 megapixel.');
  }

  const assetId = createHash('sha256').update(image).digest('hex');
  try {
    await client.send(new PutObjectCommand({ Bucket: env.r2.bucket, Key: keyFor(courseId, assetId),
      Body: image, ContentType: 'image/webp' }), { abortSignal: AbortSignal.timeout(10_000) });
  } catch {
    throw storageUnavailable();
  }
  return { src: pathFor(courseId, assetId) };
}

export async function readLessonImage(courseId: string, assetId: string, lessonId: string | undefined, user?: UserResponse) {
  await db.runTransaction(async (transaction) => {
    const access = await learningAccess(transaction, courseId, user);
    if (access.privileged) return;
    if (!lessonId) throw imageNotFound();
    const { data } = await learningLesson(transaction, access, lessonId);
    const src = pathFor(courseId, assetId);
    const images = data.type === 'TEXT' ? data.html?.matchAll(/<img\b[^>]*\ssrc="([^"]+)"/g) : undefined;
    if (!Array.from(images ?? []).some((match) => match[1] === src)) throw imageNotFound();
  });

  if (!client || !env.r2) throw storageUnavailable();
  try {
    const output = await client.send(new GetObjectCommand({ Bucket: env.r2.bucket, Key: keyFor(courseId, assetId) }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
    if (!output.Body) throw imageNotFound();
    return Buffer.from(await output.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) throw imageNotFound();
    throw storageUnavailable();
  }
}
