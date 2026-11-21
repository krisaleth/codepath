import { describe, it } from 'node:test';
import assert from 'node:assert';
import { MockSandboxRunner } from '../MockSandboxRunner.js';
import { ExecutionLimits, ExecutionRequest } from '../types.js';

describe('ADR-0001: MockSandboxRunner Tests', () => {
  const defaultLimits: ExecutionLimits = {
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    outputLimitBytes: 65536,
    pidsLimit: 30,
  };

  const runner = new MockSandboxRunner();

  it('returns OK result for normal code execution', async () => {
    const request: ExecutionRequest = {
      language: 'python3',
      code: 'print("hello")',
      stdin: 'input data',
      limits: defaultLimits,
    };

    const result = await runner.run(request);
    assert.strictEqual(result.resultType, 'OK');
    assert.ok(result.stdout.includes('input data'));
    assert.strictEqual(result.stderr, '');
  });

  it('detects COMPILE_ERROR trigger', async () => {
    const request: ExecutionRequest = {
      language: 'python3',
      code: 'def test(): COMPILE_ERROR_TRIGGER',
      limits: defaultLimits,
    };

    const result = await runner.run(request);
    assert.strictEqual(result.resultType, 'COMPILE_ERROR');
    assert.ok(result.compileMessage?.includes('Compilation failed'));
  });

  it('detects TIME_LIMIT_EXCEEDED trigger', async () => {
    const request: ExecutionRequest = {
      language: 'python3',
      code: 'while True: pass',
      limits: defaultLimits,
    };

    const result = await runner.run(request);
    assert.strictEqual(result.resultType, 'TIME_LIMIT_EXCEEDED');
    assert.strictEqual(result.executionTimeMs, 2000);
  });

  it('detects MEMORY_LIMIT_EXCEEDED trigger', async () => {
    const request: ExecutionRequest = {
      language: 'python3',
      code: 'arr = [0] * 1000000000 # MEMORY_LIMIT_EXCEEDED_TRIGGER',
      limits: defaultLimits,
    };

    const result = await runner.run(request);
    assert.strictEqual(result.resultType, 'MEMORY_LIMIT_EXCEEDED');
  });

  it('detects RUNTIME_ERROR trigger', async () => {
    const request: ExecutionRequest = {
      language: 'python3',
      code: 'x = 1 / 0 # RUNTIME_ERROR_TRIGGER',
      limits: defaultLimits,
    };

    const result = await runner.run(request);
    assert.strictEqual(result.resultType, 'RUNTIME_ERROR');
  });

  it('detects INFRA_ERROR trigger', async () => {
    const request: ExecutionRequest = {
      language: 'python3',
      code: 'INFRA_ERROR_TRIGGER',
      limits: defaultLimits,
    };

    const result = await runner.run(request);
    assert.strictEqual(result.resultType, 'INFRA_ERROR');
  });
});
