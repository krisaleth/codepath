import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';

const secure = env.SMTP_SECURE ?? env.SMTP_PORT === 465;
const credentialsPresent = Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASS);
const transport = env.SMTP_HOST && env.SMTP_FROM && credentialsPresent
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure,
      requireTLS: !secure,
      auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    })
  : null;

function otpMessage(title: string, purpose: string, otp: string, expiresInMinutes: number) {
  const instructions = `Nhập mã bên dưới trên CodePath để ${purpose}.`;
  const validity = `Mã có hiệu lực trong ${expiresInMinutes} phút.`;
  const security = `Nếu bạn không yêu cầu ${purpose}, bạn có thể bỏ qua email này. Không chia sẻ mã với bất kỳ ai.`;

  return {
    subject: `${title} CodePath`,
    text: ['CodePath', title, instructions, `Mã OTP: ${otp}`, validity, security].join('\n\n'),
    html: `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
  </head>
  <body style="margin:0;padding:0;background-color:#f1f5f9;color:#0f172a;font-family:Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;">
      <tr><td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" align="center" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
          <tr><td bgcolor="#4f46e5" style="padding:18px 24px;border-radius:11px 11px 0 0;color:#ffffff;font-size:20px;font-weight:bold;">CodePath</td></tr>
          <tr><td style="padding:24px;">
            <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;">${title}</h1>
            <p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#334155;">${instructions}</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#eef2ff;border:1px solid #c7d2fe;border-radius:8px;">
              <tr><td align="center" style="padding:16px;color:#312e81;">
                <p style="margin:0 0 6px;font-size:14px;font-weight:bold;">Mã OTP</p>
                <p style="margin:0;font-family:'Courier New',monospace;font-size:32px;font-weight:bold;line-height:1.2;letter-spacing:4px;">${otp}</p>
              </td></tr>
            </table>
            <p style="margin:12px 0 20px;text-align:center;font-size:14px;line-height:1.5;color:#475569;">${validity}</p>
            <p style="margin:0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:14px;line-height:1.5;color:#475569;">${security}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}

async function sendMail(email: string, message: ReturnType<typeof otpMessage>): Promise<void> {
  if (!transport) {
    throw new AppError(503, 'EMAIL_DELIVERY_UNAVAILABLE', 'Hệ thống chưa thể gửi mã xác nhận email.');
  }

  try {
    const result = await transport.sendMail({ from: env.SMTP_FROM, to: email, ...message });
    if (result.accepted.length === 0) {
      throw new Error('SMTP did not accept the recipient');
    }
  } catch {
    throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Không gửi được mã xác nhận. Vui lòng thử lại.');
  }
}

export const registrationMailer = {
  sendOtp(email: string, otp: string, expiresInMinutes: number): Promise<void> {
    return sendMail(email, otpMessage('Xác nhận đăng ký', 'đăng ký tài khoản', otp, expiresInMinutes));
  },
};

export const passwordResetMailer = {
  sendOtp(email: string, otp: string, expiresInMinutes: number): Promise<void> {
    return sendMail(email, otpMessage('Đặt lại mật khẩu', 'đặt lại mật khẩu', otp, expiresInMinutes));
  },
};
