import { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env.js';
import { clearLoginLimit } from '../../middlewares/rateLimiter.js';
import { authService } from './auth.service.js';
import { preparePasswordReset, resetPassword } from './password-reset.js';
import { requestRegistrationOtp } from './registration-otp.js';
import { refreshTokenTtlMs } from './token.utils.js';

const COOKIE_NAME = 'refreshToken';
const refreshCookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAME_SITE,
  path: '/api/v1/auth',
};

function setRefreshTokenCookie(res: Response, refreshToken: string): void {
  res.cookie(COOKIE_NAME, refreshToken, {
    ...refreshCookieOptions,
    maxAge: refreshTokenTtlMs,
  });
}

function clearRefreshTokenCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, refreshCookieOptions);
}

/**
 * UC-01: Register Controller
 */
export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const challenge = await requestRegistrationOtp(req.body.email);
    res.status(202).json({ data: challenge });
  } catch (error) {
    next(error);
  }
}

export async function verifyRegistrationController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await authService.verifyRegistration(req.body);
    setRefreshTokenCookie(res, result.refreshToken);

    res.status(201).json({
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * UC-02: Login Controller
 */
export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await authService.login(req.body);
    await clearLoginLimit(req.body.email.toLowerCase());
    setRefreshTokenCookie(res, result.refreshToken);

    res.status(200).json({
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * UC-02: Session Refresh Controller
 */
export async function refreshController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[COOKIE_NAME];
    const result = await authService.refresh(rawRefreshToken);
    setRefreshTokenCookie(res, result.refreshToken);

    res.status(200).json({
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    // Another browser request may already have set the replacement cookie.
    next(error);
  }
}

/**
 * UC-02: Logout Controller
 */
export async function logoutController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[COOKIE_NAME];
    await authService.logout(rawRefreshToken, req.get('Authorization'));
    clearRefreshTokenCookie(res);

    res.status(200).json({
      data: {
        message: 'Đăng xuất thành công',
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * FR-02: Get current user profile (/me)
 */
export async function getMeController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    res.status(200).json({
      data: {
        user: req.user,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateProfileController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await authService.updateProfile(req.user!.id, req.body);
    res.status(200).json({ data: { user } });
  } catch (error) {
    next(error);
  }
}

export async function changePasswordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await authService.changePassword(req.user!.id, req.body);
    clearRefreshTokenCookie(res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

export function requestPasswordResetController(req: Request, res: Response): void {
  const { challenge, deliver } = preparePasswordReset(req.body.email);
  // Account lookup and SMTP delivery have no effect on the public response.
  res.once('finish', () => {
    void deliver().catch(() => console.error('Could not deliver password reset code'));
  });
  res.status(202).json({ data: challenge });
}

export async function resetPasswordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await resetPassword(req.body);
    await clearLoginLimit(req.body.email.toLowerCase());
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}
