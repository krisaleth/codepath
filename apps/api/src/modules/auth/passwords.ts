import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const keyLength = 32;
const scryptHash = /^scrypt\$v1\$([a-f0-9]{32})\$([a-f0-9]{64})$/;
const legacyHash = /^\$2[aby]\$/;
const dummyHash = `scrypt$v1$${'0'.repeat(32)}$${'0'.repeat(64)}`;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, scryptOptions, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `scrypt$v1$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string = dummyHash): Promise<boolean> {
  if (legacyHash.test(storedHash)) {
    return bcrypt.compare(password, storedHash);
  }
  const match = scryptHash.exec(storedHash);
  if (!match) return false;
  const actual = await deriveKey(password, Buffer.from(match[1], 'hex'));
  return timingSafeEqual(actual, Buffer.from(match[2], 'hex'));
}

export function canUpgradePassword(password: string, storedHash: string): boolean {
  // At the bcrypt limit a stored credential could have been truncated.
  return legacyHash.test(storedHash) && Buffer.byteLength(password) < 72;
}
