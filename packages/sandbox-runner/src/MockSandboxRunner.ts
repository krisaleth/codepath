import {
  ExecutionRequest,
  ExecutionResult,
  ResultType,
  SandboxRunner,
} from './types.js';

/**
 * MockSandboxRunner implements the SandboxRunner interface per ADR-0001 §5.
 * Used for development, testing, and spikes without requiring a live Docker engine.
 *
 * It allows injecting specific results or inspecting code keywords (e.g. infinite loops, syntax errors)
 * to simulate sandboxed execution results.
 */
export class MockSandboxRunner implements SandboxRunner {
  private predefinedResults: Map<string, ExecutionResult> = new Map();

  /**
   * Set a predefined response for a specific code snippet or key
   */
  public setMockResult(codeSnippetOrKey: string, result: ExecutionResult): void {
    this.predefinedResults.set(codeSnippetOrKey, result);
  }

  public async run(request: ExecutionRequest): Promise<ExecutionResult> {
    // Check if a predefined result was mocked
    for (const [key, mockResult] of this.predefinedResults.entries()) {
      if (request.code.includes(key)) {
        return mockResult;
      }
    }

    // Default heuristics based on code patterns for testing
    if (request.code.includes('COMPILE_ERROR_TRIGGER')) {
      return {
        resultType: 'COMPILE_ERROR',
        stdout: '',
        stderr: 'SyntaxError: unexpected token',
        executionTimeMs: 10,
        memoryUsedKb: 1024,
        compileMessage: 'Compilation failed at line 1',
      };
    }

    if (request.code.includes('TIME_LIMIT_EXCEEDED_TRIGGER') || request.code.includes('while True: pass')) {
      return {
        resultType: 'TIME_LIMIT_EXCEEDED',
        stdout: '',
        stderr: 'Execution timed out',
        executionTimeMs: request.limits.timeLimitMs,
        memoryUsedKb: 8192,
      };
    }

    if (request.code.includes('MEMORY_LIMIT_EXCEEDED_TRIGGER')) {
      return {
        resultType: 'MEMORY_LIMIT_EXCEEDED',
        stdout: '',
        stderr: 'Out of memory: killed process',
        executionTimeMs: 150,
        memoryUsedKb: request.limits.memoryLimitMb * 1024,
      };
    }

    if (request.code.includes('RUNTIME_ERROR_TRIGGER')) {
      return {
        resultType: 'RUNTIME_ERROR',
        stdout: '',
        stderr: 'ZeroDivisionError: division by zero',
        executionTimeMs: 25,
        memoryUsedKb: 4096,
      };
    }

    if (request.code.includes('INFRA_ERROR_TRIGGER')) {
      return {
        resultType: 'INFRA_ERROR',
        stdout: '',
        stderr: 'Sandbox runner daemon unreachable',
        executionTimeMs: 0,
        memoryUsedKb: 0,
      };
    }

    // Default OK execution simulation
    return {
      resultType: 'OK',
      stdout: request.stdin ? `Mock Output for: ${request.stdin.trim()}` : 'Mock Output: Hello, World!',
      stderr: '',
      executionTimeMs: 35,
      memoryUsedKb: 12288,
    };
  }
}
