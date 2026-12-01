import type { ExecutionRequest, ExecutionResult } from '@codepath/sandbox-runner';
import { runtimeMinimumMemory } from '@codepath/sandbox-runner';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';
import { runtimeAvailable, sandboxLimits } from '../catalog/catalog.config.js';

export const codeSource = z.string().refine((value) => Buffer.byteLength(value, 'utf8') <= sandboxLimits.maxCodeBytes);
export const standardInput = z.string().refine((value) => Buffer.byteLength(value, 'utf8') <= 65_536);

const resultSchema = z.object({
  resultType: z.enum(['OK', 'COMPILE_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED',
    'MEMORY_LIMIT_EXCEEDED', 'OUTPUT_LIMIT_EXCEEDED', 'INFRA_ERROR']),
  stdout: z.string().max(sandboxLimits.outputLimitBytes),
  stderr: z.string().max(sandboxLimits.outputLimitBytes),
  executionTimeMs: z.number().int().nonnegative(),
  memoryUsedKb: z.number().int().nonnegative().nullable(),
  compileMessage: z.string().max(sandboxLimits.outputLimitBytes).optional(),
});

function unavailable() {
  return new AppError(503, 'SANDBOX_UNAVAILABLE', 'Bộ chạy mã đang bận hoặc tạm gián đoạn. Hãy thử lại sau.');
}

export function outputsMatch(actual: string, expected: string) {
  const normalize = (value: string) => value.replace(/\r\n/g, '\n').trimEnd();
  return normalize(actual) === normalize(expected);
}

export async function runCode(
  language: ExecutionRequest['language'], code: string, stdin: string,
  limits: Pick<ExecutionRequest['limits'], 'timeLimitMs' | 'memoryLimitMb'>, budgetMs = 40_000,
): Promise<ExecutionResult> {
  const minimum = runtimeMinimumMemory(language);
  if (limits.memoryLimitMb < minimum) {
    throw new AppError(422, 'LANGUAGE_MEMORY_LIMIT', `Ngôn ngữ này cần giới hạn bộ nhớ từ ${minimum} MB trở lên.`);
  }
  if (!env.sandbox || !runtimeAvailable(language) || budgetMs < 1) throw unavailable();
  const request: ExecutionRequest = {
    language, code, stdin,
    limits: {
      timeLimitMs: limits.timeLimitMs, memoryLimitMb: limits.memoryLimitMb,
      outputLimitBytes: sandboxLimits.outputLimitBytes, pidsLimit: 16,
    },
  };
  try {
    const response = await fetch(new URL('/execute', env.sandbox.origin), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(Math.min(budgetMs, 40_000)),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.sandbox.token}` },
      body: JSON.stringify(request),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw unavailable();
    }
    const result = resultSchema.parse(await response.json());
    if (result.resultType === 'INFRA_ERROR') throw unavailable();
    return result;
  } catch {
    throw unavailable();
  }
}
