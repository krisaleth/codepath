import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Judge0Runner } from '../Judge0Runner.js';
import type { ExecutionRequest } from '../types.js';

const submissionToken = '12345678-1234-1234-1234-123456789012';
const runner = new Judge0Runner(new URL('http://judge0:2358'), 'test-credentials');
const request: ExecutionRequest = {
  language: 'go113', code: 'package main\nfunc main() {}', stdin: 'Tiếng Việt',
  limits: { timeLimitMs: 2000, memoryLimitMb: 256, outputLimitBytes: 1024, pidsLimit: 16 },
};
const encode = (value: string) => Buffer.from(value).toString('base64');
const completed = {
  stdout: null, stderr: null, compile_output: null, message: null,
  time: '0.025', memory: 6400, exit_signal: null,
};

test('Judge0 submits bounded code with networking disabled, polls, and decodes output', async (context) => {
  let polls = 0;
  context.mock.method(globalThis, 'fetch', async (url: URL, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get('X-Auth-Token'), 'test-credentials');
    assert.equal(init?.redirect, 'error');
    assert.equal(url.searchParams.get('base64_encoded'), 'true');
    if (init?.method === 'POST') {
      assert.equal(url.pathname, '/submissions');
      assert.deepEqual(JSON.parse(String(init.body)), {
        language_id: 60, source_code: encode(request.code), stdin: encode(request.stdin!),
        cpu_time_limit: 2, cpu_extra_time: 0, wall_time_limit: 2, memory_limit: 262144,
        max_file_size: 1, max_processes_and_or_threads: 16, enable_network: false,
      });
      return Response.json({ token: submissionToken }, { status: 201 });
    }
    assert.equal(url.pathname, `/submissions/${submissionToken}`);
    if (++polls === 1) return Response.json({ status_id: 2 });
    return Response.json({ ...completed, status_id: 3, stdout: encode('Xin chào\n') });
  });
  assert.deepEqual(await runner.run(request), {
    resultType: 'OK', stdout: 'Xin chào\n', stderr: '', executionTimeMs: 25,
    memoryUsedKb: 6400, compileMessage: undefined,
  });
  assert.equal(polls, 2);
});

test('Judge0 maps verdicts and bounds combined output', async (context) => {
  const cases = [
    { reply: { status_id: 6, compile_output: encode('syntax error') }, expected: 'COMPILE_ERROR' },
    { reply: { status_id: 5 }, expected: 'TIME_LIMIT_EXCEEDED' },
    { reply: { status_id: 7 }, expected: 'RUNTIME_ERROR' },
    { reply: { status_id: 12, message: encode('Memory limit exceeded') }, expected: 'MEMORY_LIMIT_EXCEEDED' },
    { reply: { status_id: 3, stdout: encode('x'.repeat(1024)), stderr: encode('too much') }, expected: 'OUTPUT_LIMIT_EXCEEDED' },
    { reply: { status_id: 13 }, expected: 'INFRA_ERROR' },
  ];
  let next = 0;
  context.mock.method(globalThis, 'fetch', async (_url: URL, init?: RequestInit) => init?.method === 'POST'
    ? Response.json({ token: submissionToken }, { status: 201 })
    : Response.json({ ...completed, ...cases[next++].reply }));
  for (const { expected } of cases) {
    const result = await runner.run(request);
    assert.equal(result.resultType, expected);
    assert.ok(Buffer.byteLength(result.stdout + result.stderr) <= request.limits.outputLimitBytes);
    if (expected === 'COMPILE_ERROR') assert.equal(result.compileMessage, 'syntax error');
  }
});

test('Judge0 handles blank source as a compile error before submitting', async (context) => {
  const fetch = context.mock.method(globalThis, 'fetch');
  assert.equal((await runner.run({ ...request, code: '\n  ' })).resultType, 'COMPILE_ERROR');
  assert.equal(fetch.mock.callCount(), 0);
});
