import { z } from 'zod';

/**
 * UC-01: Register schema validation.
 * NFR-01: Password min 8 characters.
 * NFR-03: Zod validation.
 * AC-31: Public registration only allows LEARNER or INSTRUCTOR. Reject ADMIN.
 */
export const registerSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự'),
  displayName: z
    .string()
    .min(2, 'Tên hiển thị phải có ít nhất 2 ký tự')
    .max(100, 'Tên hiển thị không được vượt quá 100 ký tự'),
  role: z.enum(['LEARNER', 'INSTRUCTOR'], {
    errorMap: () => ({ message: 'Vai trò chỉ có thể là LEARNER hoặc INSTRUCTOR' }),
  }),
});

export type RegisterInput = z.infer<typeof registerSchema>;

/**
 * UC-02: Login schema validation.
 */
export const loginSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z.string().min(1, 'Mật khẩu không được để trống'),
});

export type LoginInput = z.infer<typeof loginSchema>;
