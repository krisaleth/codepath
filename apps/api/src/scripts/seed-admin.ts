import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { db, Timestamp } from '../db/firestore.js';
import { AppError } from '../errors/AppError.js';
import { hashPassword } from '../modules/auth/passwords.js';
import type { UserDocument } from '../types/auth.types.js';

const seedInput = z.object({
  email: z.email(),
  password: z.string().min(12).max(256),
});

async function seed() {
  const input = seedInput.parse(JSON.parse(readFileSync(0, 'utf8')));
  const normalizedEmail = input.email.toLowerCase();
  const passwordHash = await hashPassword(input.password);
  const userId = randomUUID();
  const users = db.collection('users');
  const emailRef = db.collection('emails').doc(normalizedEmail);
  const marker = db.collection('settings').doc('admin-bootstrap');

  await db.runTransaction(async (transaction) => {
    const bootstrapped = await transaction.get(marker);
    const existingEmail = await transaction.get(emailRef);
    const existingAdmins = await transaction.get(users.where('role', '==', 'ADMIN').limit(1).select());
    if (bootstrapped.exists || !existingAdmins.empty) {
      throw new AppError(409, 'ADMIN_ALREADY_SEEDED', 'Project đã có tài khoản quản trị viên.');
    }
    if (existingEmail.exists) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã thuộc một tài khoản hiện có.');
    }
    const now = Timestamp.now();
    const user: UserDocument = {
      id: userId, role: 'ADMIN', email: input.email, normalizedEmail, displayName: 'Quản trị viên',
      isActive: true, passwordHash, sessionVersion: 0, createdAt: now, updatedAt: now,
    };
    transaction.create(users.doc(userId), user);
    transaction.create(emailRef, { userId, createdAt: now });
    transaction.create(marker, { userId, createdAt: now });
  });
  console.log('Tài khoản quản trị viên đầu tiên đã được tạo.');
}

try {
  await seed();
} catch (error) {
  console.error(error instanceof AppError ? error.message : 'Không tạo được tài khoản quản trị viên. Kiểm tra dữ liệu đầu vào và kết nối Firestore.');
  process.exitCode = 1;
} finally {
  await db.terminate();
}
