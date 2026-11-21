import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { authRateLimiter } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import {
  getMeController,
  loginController,
  logoutController,
  refreshController,
  registerController,
} from './auth.controller.js';
import { loginSchema, registerSchema } from './auth.schema.js';

export const authRouter: Router = Router();

/**
 * UC-01: Đăng ký tài khoản (Register)
 * POST /api/v1/auth/register
 */
authRouter.post('/register', authRateLimiter, validate(registerSchema), registerController);

/**
 * UC-02: Đăng nhập (Login)
 * POST /api/v1/auth/login
 */
authRouter.post('/login', authRateLimiter, validate(loginSchema), loginController);

/**
 * UC-02: Làm mới phiên (Session Refresh)
 * POST /api/v1/auth/refresh
 */
authRouter.post('/refresh', refreshController);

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
