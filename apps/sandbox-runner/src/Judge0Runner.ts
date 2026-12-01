import { setTimeout as wait } from 'node:timers/promises';
import { judge0LanguageId, judge0RuntimePattern } from './types.js';
import type { ExecutionRequest, ExecutionResult, ResultType, SandboxRunner } from './types.js';

const unavailable: ExecutionResult = {
  resultType: 'INFRA_ERROR', stdout: '', stderr: '', executionTimeMs: 0, memoryUsedKb: null,
};
const resultFields = 'status_id,stdout,stderr,compile_output,message,time,memory,exit_signal';
const nonSourceLanguageIds = new Set([43, 44, 89]);
const nonSourceLanguages = new Set(['plain text', 'executable', 'multi-file program']);
type Judge0Language = { id: number; name: string };

interface Judge0Result {
  status_id: number;
  stdout: string | null;
  stderr: string | null;
  compile_output: string | null;
  message: string | null;
  time: string | null;
  memory: number | null;
  exit_signal: number | null;
}

function decode(value: string | null) {
  if (value === null) return Buffer.alloc(0);
  return Buffer.from(value, 'base64');
}

function verdict(result: Judge0Result, outputBytes: number, limit: number): ResultType {
  if (result.status_id === 6) return 'COMPILE_ERROR';
  if (result.status_id === 5) return 'TIME_LIMIT_EXCEEDED';
  if (result.status_id === 13 || result.status_id === 14) return 'INFRA_ERROR';
  if (outputBytes > limit || result.exit_signal === 25) return 'OUTPUT_LIMIT_EXCEEDED';
  const message = decode(result.message).toString('utf8');
  if (/out of memory|memory limit exceeded/i.test(message)) return 'MEMORY_LIMIT_EXCEEDED';
  if (result.status_id === 3) return 'OK';
  if (result.status_id >= 7 && result.status_id <= 12) return 'RUNTIME_ERROR';
  return 'INFRA_ERROR';
}

export class Judge0Runner implements SandboxRunner {
  private languageCatalog?: { expires: number; languages: Judge0Language[] };

  constructor(private readonly url: URL, private readonly token: string) {}

  async listLanguages(): Promise<Judge0Language[]> {
    if (this.languageCatalog && this.languageCatalog.expires > Date.now()) return this.languageCatalog.languages;
    const response = await fetch(new URL('/languages', this.url), {
      headers: { 'X-Auth-Token': this.token }, signal: AbortSignal.timeout(3000), redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Judge0 language catalog is unavailable');
    }
    const entries: unknown = await response.json();
    if (!Array.isArray(entries)) throw new Error('Invalid Judge0 language catalog');
    const languages = entries.flatMap((entry: Partial<Judge0Language> | null) => {
      if (typeof entry?.id !== 'number' || !Number.isInteger(entry.id) || entry.id < 1 || entry.id > 999_999_999 ||
          typeof entry.name !== 'string') return [];
      const name = entry.name.trim();
      if (!name || name.length > 160 || nonSourceLanguageIds.has(entry.id) || nonSourceLanguages.has(name.toLowerCase())) return [];
      return [{ id: entry.id, name }];
    });
    this.languageCatalog = { languages, expires: Date.now() + 30_000 };
    return languages;
  }

  async run(request: ExecutionRequest): Promise<ExecutionResult> {
    const language = judge0LanguageId(request.language);
    if (!language) return unavailable;
    if (!request.code.trim()) {
      return { ...unavailable, resultType: 'COMPILE_ERROR', compileMessage: 'Mã nguồn trống.' };
    }

    const signal = AbortSignal.timeout(35_000);
    const headers = { 'X-Auth-Token': this.token, 'Content-Type': 'application/json' };
    const { timeLimitMs, memoryLimitMb, outputLimitBytes, pidsLimit } = request.limits;
    try {
      if (judge0RuntimePattern.test(request.language) && !(await this.listLanguages()).some(({ id }) => id === language)) return unavailable;
      const response = await fetch(new URL('/submissions?base64_encoded=true', this.url), {
        method: 'POST', headers, signal, redirect: 'error',
        body: JSON.stringify({
          language_id: language,
          source_code: Buffer.from(request.code).toString('base64'),
          stdin: Buffer.from(request.stdin ?? '').toString('base64'),
          cpu_time_limit: timeLimitMs / 1000,
          cpu_extra_time: 0,
          wall_time_limit: timeLimitMs / 1000,
          memory_limit: memoryLimitMb * 1024,
          max_file_size: Math.ceil(outputLimitBytes / 1024),
          max_processes_and_or_threads: pidsLimit,
          enable_network: false,
        }),
      });
      if (!response.ok) { await response.body?.cancel(); return unavailable; }
      const { token } = await response.json() as { token?: unknown };
      if (typeof token !== 'string' || !/^[a-f0-9-]{36}$/i.test(token)) return unavailable;

      const resultUrl = new URL(`/submissions/${token}?base64_encoded=true&fields=${resultFields}`, this.url);
      while (!signal.aborted) {
        await wait(150, undefined, { signal });
        const poll = await fetch(resultUrl, { headers, signal, redirect: 'error' });
        if (!poll.ok) { await poll.body?.cancel(); return unavailable; }
        const result = await poll.json() as Judge0Result;
        if (result.status_id === 1 || result.status_id === 2) continue;

        const stdout = decode(result.stdout);
        const stderr = decode(result.stderr);
        const time = Number(result.time);
        const memory = result.memory;
        return {
          resultType: verdict(result, stdout.length + stderr.length, outputLimitBytes),
          stdout: stdout.subarray(0, outputLimitBytes).toString('utf8'),
          stderr: stderr.subarray(0, Math.max(0, outputLimitBytes - stdout.length)).toString('utf8'),
          executionTimeMs: Number.isFinite(time) && time >= 0 ? Math.round(time * 1000) : 0,
          memoryUsedKb: typeof memory === 'number' && Number.isSafeInteger(memory) && memory >= 0 ? memory : null,
          compileMessage: result.compile_output ? decode(result.compile_output).subarray(0, outputLimitBytes).toString('utf8') : undefined,
        };
      }
    } catch {
      return unavailable;
    }
    return unavailable;
  }
}
