import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';

const languagesSchema = z.array(z.object({ id: z.number().int().min(1).max(999_999_999), name: z.string().min(1).max(160) })).max(512);

export async function listJudge0Languages() {
  if (!env.JUDGE0_ENABLED || !env.sandbox) return { status: 'disabled' as const, languages: [] };
  try {
    const response = await fetch(new URL('/languages', env.sandbox.origin), {
      headers: { Authorization: `Bearer ${env.sandbox.token}` }, signal: AbortSignal.timeout(4000), redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Judge0 language catalog is unavailable');
    }
    return { status: 'ready' as const, languages: languagesSchema.parse(await response.json()) };
  } catch {
    return { status: 'unavailable' as const, languages: [] };
  }
}

export async function requireJudge0Language(id: number) {
  const catalog = await listJudge0Languages();
  if (catalog.status === 'unavailable') throw new AppError(503, 'JUDGE0_UNAVAILABLE', 'Chưa tải được danh sách ngôn ngữ từ Judge0.');
  const language = catalog.languages.find((entry) => entry.id === id);
  if (!language) throw new AppError(422, 'RUNTIME_UNAVAILABLE', 'Phiên bản này hiện không có trong Judge0.');
  return language;
}
