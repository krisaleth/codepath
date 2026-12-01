import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import type { ExecutionRequest, ExecutionResult, ResultType, SandboxRunner } from './types.js';
import { isStaticRuntime, judge0LanguageId, judge0RuntimePattern, languageRuntimes, runtimeMinimumMemory } from './types.js';

const exec = promisify(execFile);
const image = 'codepath-execution-sandbox:local';
const resultTypes = new Set<ResultType>(['OK', 'COMPILE_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED',
  'MEMORY_LIMIT_EXCEEDED', 'OUTPUT_LIMIT_EXCEEDED', 'INFRA_ERROR']);

function validLimit(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function isExecutionRequest(value: unknown): value is ExecutionRequest {
  if (!value || typeof value !== 'object') return false;
  const request = value as Partial<ExecutionRequest>;
  const limits = request.limits;
  return typeof request.language === 'string' && (isStaticRuntime(request.language) || judge0RuntimePattern.test(request.language)) &&
    typeof request.code === 'string' && Buffer.byteLength(request.code) <= 65_536 &&
    (request.stdin === undefined || typeof request.stdin === 'string' && Buffer.byteLength(request.stdin) <= 65_536) &&
    Boolean(limits && validLimit(limits.timeLimitMs, 1, 10_000) &&
      validLimit(limits.memoryLimitMb, runtimeMinimumMemory(request.language), 512) &&
      validLimit(limits.outputLimitBytes, 1, 65_536) && validLimit(limits.pidsLimit, 1, 32));
}

function failure(resultType: ResultType): ExecutionResult {
  return { resultType, stdout: '', stderr: '', executionTimeMs: 0, memoryUsedKb: null };
}

function docker(...args: string[]) {
  return exec('docker', args, { timeout: 6000, windowsHide: true, maxBuffer: 8192 });
}

function attach(args: string[], request: ExecutionRequest): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    const child = spawn('docker', args, { windowsHide: true });
    const json: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => {
      resolve(failure('INFRA_ERROR'));
      child.kill();
    }, 19_000 + request.limits.timeLimitMs);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= 850_000) json.push(chunk);
      else child.kill();
    });
    child.stderr.resume();
    child.on('error', () => { clearTimeout(timer); resolve(failure('INFRA_ERROR')); });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(Buffer.concat(json).toString('utf8')) as ExecutionResult;
        if (resultTypes.has(result.resultType) && typeof result.stdout === 'string' && typeof result.stderr === 'string' &&
            validLimit(result.executionTimeMs, 0, 60_000) &&
            (result.memoryUsedKb === null || validLimit(result.memoryUsedKb, 0, Number.MAX_SAFE_INTEGER))) {
          resolve(result);
          return;
        }
      } catch {}
      // The kernel may kill the supervisor before it can report a cgroup OOM.
      resolve(failure(code === 137 ? 'MEMORY_LIMIT_EXCEEDED' : 'INFRA_ERROR'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(request));
  });
}

export class DockerRunner implements SandboxRunner {
  async run(request: ExecutionRequest): Promise<ExecutionResult> {
    if (!isExecutionRequest(request) || !isStaticRuntime(request.language) || judge0LanguageId(request.language)) return failure('INFRA_ERROR');
    const name = `codepath-run-${randomUUID()}`;
    const { memoryLimitMb, pidsLimit } = request.limits;
    const memory = `${memoryLimitMb}m`;
    const execTmp = languageRuntimes[request.language].nativeExecutable ? 'exec' : 'noexec';
    try {
      const execution = await attach(['run', '--rm', '--name', name, '--pull', 'never', '--interactive',
        '--network', 'none', '--read-only', '--user', '10001:10001', '--cap-drop', 'ALL',
        '--security-opt', 'no-new-privileges=true', '--ipc', 'none', '--cgroupns', 'private',
        '--tmpfs', `/tmp:rw,${execTmp},nosuid,nodev,size=16m`, '--log-driver', 'none', '--cpus', '1',
        '--memory', memory, '--memory-swap', memory, '--pids-limit', String(pidsLimit), image], request);
      if (execution.resultType === 'INFRA_ERROR') {
        try { await docker('rm', '--force', name); } catch {}
      }
      return execution;
    } catch {
      try { await docker('rm', '--force', name); } catch {}
      return failure('INFRA_ERROR');
    }
  }
}
