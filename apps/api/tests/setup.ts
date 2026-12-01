import { randomBytes } from 'node:crypto';
import { getApp } from 'firebase-admin/app';

const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const port = Number(/^(?:127\.0\.0\.1|localhost):(\d+)$/.exec(host)?.[1]);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Integration tests require a loopback FIRESTORE_EMULATOR_HOST with a valid port');
}

const emulatorHost = `127.0.0.1:${port}`;
const projectId = `demo-codepath-test-${randomBytes(5).toString('hex')}`;
process.env.FIRESTORE_EMULATOR_HOST = emulatorHost;
process.env.FIREBASE_PROJECT_ID = projectId;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAME_SITE = 'lax';
const redisTestUrl = process.env.CODEPATH_TEST_REDIS_URL ?? '';
if (redisTestUrl && !/^redis:\/\/127\.0\.0\.1:\d{1,5}$/.test(redisTestUrl)) {
  throw new Error('Grading integration tests require a loopback Redis URL');
}
process.env.REDIS_URL = redisTestUrl;
process.env.RATE_LIMIT_AUTH_PER_IP = '500';
process.env.RATE_LIMIT_DISABLED = 'false';

// Initialize Firebase only after the emulator and dedicated project have been selected.
const { db } = await import('../src/db/firestore.js');
const { app } = await import('../src/app.js');
const { passwordResetMailer, registrationMailer } = await import('../src/modules/auth/auth-mailer.js');
export { app, db, passwordResetMailer, registrationMailer };

export async function clearFirestore(): Promise<void> {
  if (process.env.FIRESTORE_EMULATOR_HOST !== emulatorHost || getApp().options.projectId !== projectId) {
    throw new Error('Refusing to clear data outside the isolated Firestore test project');
  }

  const collections = ['users', 'emails', 'refresh_tokens', 'registration_otps', 'password_reset_otps'];
  for (const collName of collections) {
    const snapshot = await db.collection(collName).get();
    const batch = db.batch();
    snapshot.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });
    if (snapshot.size > 0) {
      await batch.commit();
    }
  }
}
