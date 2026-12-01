import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { env } from '../../config/env.js';
import { db } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { registrationMailer } from './auth-mailer.js';
import { hashToken } from './token.utils.js';

const expiresInSeconds = 10 * 60;
const resendAfterSeconds = 60;
const sendWindowMs = 60 * 60 * 1000;
const maxSendsPerWindow = 5;
const maxAttempts = 5;

interface RegistrationOtp {
  id: string;
  otpHash: string;
  expiresAt: number;
  nextSendAt: number;
  sendWindowStart: number;
  sendsInWindow: number;
  attempts: number;
}

function registrationOtpRef(normalizedEmail: string) {
  return db.collection('registration_otps').doc(hashToken(normalizedEmail));
}

function digestOtp(challengeId: string, otp: string) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update('codepath-registration-otp\0')
    .update(challengeId)
    .update(otp)
    .digest();
}

export async function requestRegistrationOtp(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const challengeRef = registrationOtpRef(normalizedEmail);
  const emailRef = db.collection('emails').doc(normalizedEmail);
  const id = randomUUID();
  const otp = randomInt(1_000_000).toString().padStart(6, '0');
  const otpHash = digestOtp(id, otp).toString('hex');

  await db.runTransaction(async (transaction) => {
    const emailDoc = await transaction.get(emailRef);
    if (emailDoc.exists) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được đăng ký trong hệ thống');
    }
    const previous = (await transaction.get(challengeRef)).data() as RegistrationOtp | undefined;
    const now = Date.now();
    if (previous && previous.nextSendAt > now) {
      throw new AppError(429, 'OTP_RESEND_TOO_SOON', 'Vui lòng đợi 60 giây trước khi gửi lại mã.');
    }

    const withinWindow = previous && now - previous.sendWindowStart < sendWindowMs;
    const sendsInWindow = withinWindow ? previous.sendsInWindow : 0;
    if (sendsInWindow >= maxSendsPerWindow) {
      throw new AppError(429, 'OTP_SEND_LIMIT', 'Email này đã yêu cầu quá nhiều mã. Vui lòng thử lại sau.');
    }

    const challenge: RegistrationOtp = {
      id,
      otpHash,
      expiresAt: now + expiresInSeconds * 1000,
      nextSendAt: now + resendAfterSeconds * 1000,
      sendWindowStart: withinWindow ? previous.sendWindowStart : now,
      sendsInWindow: sendsInWindow + 1,
      attempts: 0,
    };
    transaction.set(challengeRef, challenge);
  });

  try {
    await registrationMailer.sendOtp(email.trim(), otp, expiresInSeconds / 60);
  } catch (error) {
    await db.runTransaction(async (transaction) => {
      const challenge = await transaction.get(challengeRef);
      if (challenge.get('id') === id) {
        transaction.update(challengeRef, { expiresAt: 0 });
      }
    });
    throw error;
  }

  return { id, expiresInSeconds, resendAfterSeconds };
}

export async function checkRegistrationOtp(
  transaction: Transaction,
  normalizedEmail: string,
  challengeId: string,
  otp: string,
) {
  const challengeRef = registrationOtpRef(normalizedEmail);
  const challenge = (await transaction.get(challengeRef)).data() as RegistrationOtp | undefined;
  if (!challenge || challenge.id !== challengeId ||
      challenge.expiresAt <= Date.now() || challenge.attempts >= maxAttempts) {
    return null;
  }

  const expected = Buffer.from(challenge.otpHash, 'hex');
  if (!timingSafeEqual(digestOtp(challengeId, otp), expected)) {
    transaction.update(challengeRef, { attempts: challenge.attempts + 1 });
    return null;
  }

  return challengeRef;
}
