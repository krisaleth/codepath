import { raw, Router } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';
import { requireAuth } from '../../middlewares/auth.js';
import {
  authRateLimiter, avatarRateLimiter, loginAccountRateLimiter, passwordChangeRateLimiter,
  passwordResetAttemptLimit, passwordResetCooldown, passwordResetSendLimit, refreshRateLimiter,
} from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { sendData } from '../../middlewares/sendData.js';
import { uploadedImageTypes } from '../../storage/uploaded-image.js';
import { authService } from './auth.service.js';
import { readAvatar, removeAvatar, uploadAvatar } from './avatar.service.js';
import {
  getMeController,
  changePasswordController,
  loginController,
  logoutController,
  refreshController,
  registerController,
  requestPasswordResetController,
  resetPasswordController,
  updateProfileController,
  verifyRegistrationController,
} from './auth.controller.js';
import {
  loginSchema, passwordChangeSchema, passwordResetRequestSchema, passwordResetSchema,
  profileSchema, registerSchema, verifyRegistrationSchema,
} from './auth.schema.js';

export const authRouter: Router = Router();
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

authRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('Origin');
  if (!safeMethods.has(req.method) && origin !== undefined && !env.corsOrigins.includes(origin)) {
    next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Nguồn gửi yêu cầu không được phép'));
    return;
  }
  next();
});

/**
 * UC-01: Đăng ký tài khoản (Register)
 * POST /api/v1/auth/register
 */
authRouter.post('/register', authRateLimiter, validate(registerSchema), registerController);
authRouter.post('/register/verify', authRateLimiter, validate(verifyRegistrationSchema), verifyRegistrationController);

/**
 * UC-02: Đăng nhập (Login)
 * POST /api/v1/auth/login
 */
authRouter.post('/login', authRateLimiter, validate(loginSchema), loginAccountRateLimiter, loginController);
authRouter.post('/password/reset/request', authRateLimiter, validate(passwordResetRequestSchema),
  passwordResetCooldown, passwordResetSendLimit, requestPasswordResetController);
authRouter.post('/password/reset', authRateLimiter, validate(passwordResetSchema), passwordResetAttemptLimit, resetPasswordController);

/**
 * UC-02: Làm mới phiên (Session Refresh)
 * POST /api/v1/auth/refresh
 */
authRouter.post('/refresh', refreshRateLimiter, refreshController);

/**
 * UC-02: Đăng xuất (Logout)
 * POST /api/v1/auth/logout
 */
authRouter.post('/logout', logoutController);

/**
 * FR-02: Xem hồ sơ người dùng hiện tại
 * GET /api/v1/auth/me
 */
authRouter.get('/me', requireAuth, getMeController);
authRouter.patch('/me', requireAuth, validate(profileSchema), updateProfileController);
authRouter.get('/me/avatar', requireAuth, async (req, res, next) => {
  try {
    const user = req.user!;
    const image = await readAvatar(user.id, user.avatarId);
    res.type('image/webp').send(image);
  } catch (error) {
    next(error);
  }
});
authRouter.put('/me/avatar', requireAuth, avatarRateLimiter, raw({ type: uploadedImageTypes, limit: '5mb', inflate: false }),
  sendData(async (req, id) => ({ user: authService.sanitizeUser(await uploadAvatar(id, req.body)) })));
authRouter.delete('/me/avatar', requireAuth, avatarRateLimiter,
  sendData(async (_, id) => ({ user: authService.sanitizeUser(await removeAvatar(id)) })));
authRouter.post('/me/password', authRateLimiter, requireAuth, validate(passwordChangeSchema), passwordChangeRateLimiter, changePasswordController);
