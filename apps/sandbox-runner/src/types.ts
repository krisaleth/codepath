/**
 * ADR-0001: SandboxRunner contract and verdict definitions.
 * Corresponds to §3.3 (Submission verdicts), §3.6 (Sandbox constraints), UC-27.
 */

export type ResultType =
  | 'OK'
  | 'COMPILE_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'OUTPUT_LIMIT_EXCEEDED'
  | 'INFRA_ERROR';

export const runtimeIds = ['python3', 'javascript', 'cpp17', 'c11', 'cpp20', 'ruby', 'lua54', 'java13', 'go113', 'csharp-mono'] as const;
export type StaticRuntime = typeof runtimeIds[number];
export type Judge0Runtime = `judge0-${number}`;
export type SupportedLanguage = StaticRuntime | Judge0Runtime;
export const judge0RuntimePattern = /^judge0-[1-9][0-9]{0,8}$/;

const legacyJudge0Ids: Partial<Record<StaticRuntime, number>> = {
  java13: 62,
  go113: 60,
  'csharp-mono': 51,
};

export const languageRuntimes = {
  python3: { name: 'Python 3', editorLanguage: 'python', minimumMemoryMb: 16, nativeExecutable: false },
  javascript: { name: 'JavaScript', editorLanguage: 'javascript', minimumMemoryMb: 64, nativeExecutable: false },
  cpp17: { name: 'C++17', editorLanguage: 'cpp', minimumMemoryMb: 128, nativeExecutable: true },
  c11: { name: 'C11', editorLanguage: 'c', minimumMemoryMb: 64, nativeExecutable: true },
  cpp20: { name: 'C++20', editorLanguage: 'cpp', minimumMemoryMb: 128, nativeExecutable: true },
  ruby: { name: 'Ruby', editorLanguage: 'ruby', minimumMemoryMb: 32, nativeExecutable: false },
  lua54: { name: 'Lua 5.4', editorLanguage: 'lua', minimumMemoryMb: 16, nativeExecutable: false },
  java13: { name: 'Java (OpenJDK 13)', editorLanguage: 'java', minimumMemoryMb: 128, nativeExecutable: false },
  go113: { name: 'Go 1.13', editorLanguage: 'go', minimumMemoryMb: 64, nativeExecutable: true },
  'csharp-mono': { name: 'C# (Mono 6.6)', editorLanguage: 'csharp', minimumMemoryMb: 64, nativeExecutable: true },
} satisfies Record<StaticRuntime, { name: string; editorLanguage: string; minimumMemoryMb: number; nativeExecutable: boolean }>;

export function isStaticRuntime(runtime: string): runtime is StaticRuntime {
  return Object.hasOwn(languageRuntimes, runtime);
}

export function judge0LanguageId(runtime: string): number | undefined {
  if (judge0RuntimePattern.test(runtime)) return Number(runtime.slice('judge0-'.length));
  return isStaticRuntime(runtime) ? legacyJudge0Ids[runtime] : undefined;
}

export function runtimeMinimumMemory(runtime: SupportedLanguage): number {
  if (isStaticRuntime(runtime)) return languageRuntimes[runtime].minimumMemoryMb;
  const id = judge0LanguageId(runtime);
  const legacy = id && runtimeIds.find((entry) => legacyJudge0Ids[entry] === id);
  return legacy ? languageRuntimes[legacy].minimumMemoryMb : 128;
}

export interface ExecutionLimits {
  /** Maximum CPU time in milliseconds (default 2000, max 10000 per §3.6) */
  timeLimitMs: number;
  /** Maximum memory in MB (default 256, max 512 per §3.6) */
  memoryLimitMb: number;
  /** Maximum output size in bytes (default 65536 per §3.6) */
  outputLimitBytes: number;
  /** Maximum process limit to prevent fork bombs per §3.6 */
  pidsLimit: number;
}

export interface ExecutionRequest {
  language: SupportedLanguage;
  /** Source code, max 64 KB per §3.6 and BR-13 */
  code: string;
  stdin?: string;
  limits: ExecutionLimits;
}

export interface ExecutionResult {
  resultType: ResultType;
  stdout: string;
  stderr: string;
  executionTimeMs: number;
  memoryUsedKb: number | null;
  compileMessage?: string;
}

/**
 * Common abstraction for sandbox runners (ADR-0001 §5).
 * Implemented by MockSandboxRunner for M0/M1 and later by DockerRunner or Judge0.
 */
export interface SandboxRunner {
  run(request: ExecutionRequest): Promise<ExecutionResult>;
}
