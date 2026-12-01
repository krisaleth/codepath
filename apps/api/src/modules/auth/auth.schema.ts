import { z } from 'zod';

const emailSchema = z.string().trim().pipe(z.email('Email không đúng định dạng'));
const newPasswordSchema = z.string()
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .max(256, 'Mật khẩu tối đa 256 ký tự');
const otpSchema = z.string().regex(/^\d{6}$/, 'Mã xác nhận phải có 6 chữ số');

/**
 * UC-01: Register schema validation.
 * NFR-01: Password min 8 characters.
 * NFR-03: Zod validation.
 * AC-31: Public registration only allows LEARNER or INSTRUCTOR. Reject ADMIN.
 */
export const registerSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: z
    .string()
    .min(2, 'Tên hiển thị phải có ít nhất 2 ký tự')
    .max(100, 'Tên hiển thị không được vượt quá 100 ký tự'),
  role: z.enum(['LEARNER', 'INSTRUCTOR'], {
    error: 'Vai trò chỉ có thể là LEARNER hoặc INSTRUCTOR',
  }),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const verifyRegistrationSchema = registerSchema.extend({
  challengeId: z.uuid(),
  otp: otpSchema,
});

export type VerifyRegistrationInput = z.infer<typeof verifyRegistrationSchema>;

/**
 * UC-02: Login schema validation.
 */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Mật khẩu không được để trống'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  bio: z.string().trim().max(1000),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: newPasswordSchema,
});

export const passwordResetRequestSchema = z.object({ email: emailSchema });
export const passwordResetSchema = passwordResetRequestSchema.extend({
  challengeId: z.uuid(),
  otp: otpSchema,
  newPassword: newPasswordSchema,
});

export type ProfileInput = z.infer<typeof profileSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
export type PasswordResetInput = z.infer<typeof passwordResetSchema>;
