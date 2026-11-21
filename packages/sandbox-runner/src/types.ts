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

export type SupportedLanguage = 'python3' | 'javascript' | 'cpp17';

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
  memoryUsedKb: number;
  compileMessage?: string;
}

/**
 * Common abstraction for sandbox runners (ADR-0001 §5).
 * Implemented by MockSandboxRunner for M0/M1 and later by DockerRunner or Judge0.
 */
export interface SandboxRunner {
  run(request: ExecutionRequest): Promise<ExecutionResult>;
}
