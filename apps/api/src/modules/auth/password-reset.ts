import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { env } from '../../config/env.js';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { EmailDocument, UserDocument } from '../../types/auth.types.js';
import { passwordResetMailer } from './auth-mailer.js';
import type { PasswordResetInput } from './auth.schema.js';
import { hashPassword } from './passwords.js';

const expiresInSeconds = 600;
const resendAfterSeconds = 60;
const challenges = db.collection('password_reset_otps');

interface PasswordResetOtp {
  id: string;
  otpHash: string;
  requestedAt: number;
  expiresAt: number;
  userId: string;
  sessionVersion: number;
}

function digestOtp(challengeId: string, otp: string) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update('codepath-password-reset-otp\0')
    .update(challengeId)
    .update(otp)
    .digest();
}

function challengeFor(normalizedEmail: string) {
  const key = createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update('codepath-password-reset-email\0').update(normalizedEmail).digest('hex');
  return challenges.doc(key);
}

async function findActiveAccount(transaction: Transaction, normalizedEmail: string) {
  const email = (await transaction.get(db.collection('emails').doc(normalizedEmail))).data() as EmailDocument | undefined;
  if (!email) return;

  const ref = db.collection('users').doc(email.userId);
  const user = (await transaction.get(ref)).data() as UserDocument | undefined;
  if (!user?.isActive || user.normalizedEmail !== normalizedEmail) return;
  return { ref, user };
}

export function preparePasswordReset(email: string) {
  const id = randomUUID();
  const requestedAt = Date.now();
  return {
    challenge: { id, expiresInSeconds, resendAfterSeconds },
    deliver: () => sendPasswordResetOtp(email.toLowerCase(), id, requestedAt),
  };
}

async function sendPasswordResetOtp(normalizedEmail: string, id: string, requestedAt: number) {
  const otp = randomInt(1_000_000).toString().padStart(6, '0');
  const expiresAt = requestedAt + expiresInSeconds * 1000;
  const delivery = await db.runTransaction(async (transaction) => {
    const account = await findActiveAccount(transaction, normalizedEmail);
    if (!account) return;

    const ref = challengeFor(normalizedEmail);
    const previous = (await transaction.get(ref)).data() as PasswordResetOtp | undefined;
    if (expiresAt <= Date.now() || (previous && previous.requestedAt > requestedAt)) return;

    const challenge: PasswordResetOtp = {
      id, requestedAt, expiresAt, userId: account.ref.id,
      otpHash: digestOtp(id, otp).toString('hex'),
      sessionVersion: account.user.sessionVersion ?? 0,
    };
    transaction.set(ref, challenge);
    return { ref, email: account.user.email };
  });
  if (!delivery) return;

  try {
    await passwordResetMailer.sendOtp(delivery.email, otp, expiresInSeconds / 60);
  } catch (error) {
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(delivery.ref);
      if (current.get('id') === id) transaction.delete(delivery.ref);
    });
    throw error;
  }
}

export async function resetPassword(input: PasswordResetInput) {
  const normalizedEmail = input.email.toLowerCase();
  const challengeRef = challengeFor(normalizedEmail);
  const submitted = digestOtp(input.challengeId, input.otp);
  const reset = await db.runTransaction(async (transaction) => {
    const challenge = (await transaction.get(challengeRef)).data() as PasswordResetOtp | undefined;
    if (!challenge || challenge.id !== input.challengeId || challenge.expiresAt <= Date.now()) return false;
    const stored = Buffer.from(challenge.otpHash, 'hex');
    if (stored.length !== submitted.length || !timingSafeEqual(submitted, stored)) return false;

    const account = await findActiveAccount(transaction, normalizedEmail);
    if (!account || account.ref.id !== challenge.userId) return false;
    const sessionVersion = account.user.sessionVersion ?? 0;
    if (challenge.sessionVersion !== sessionVersion) return false;

    const passwordHash = await hashPassword(input.newPassword);
    if (challenge.expiresAt <= Date.now()) return false;
    transaction.update(account.ref, { passwordHash, sessionVersion: sessionVersion + 1, updatedAt: Timestamp.now() });
    transaction.delete(challengeRef);
    return true;
  });

  if (!reset) {
    throw new AppError(400, 'RESET_OTP_INVALID', 'Mã đặt lại mật khẩu sai hoặc đã hết hiệu lực. Bạn có thể yêu cầu mã mới.');
  }
}
