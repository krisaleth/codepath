import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DockerRunner } from '../DockerRunner.js';
import type { SupportedLanguage } from '../types.js';

const enabled = process.env.SANDBOX_INTEGRATION_TEST === 'true';
const runner = new DockerRunner();
const run = (language: SupportedLanguage, code: string, memoryLimitMb = 256, timeLimitMs = 1500) =>
  runner.run({ language, code, stdin: '9\n', limits: { timeLimitMs, memoryLimitMb, outputLimitBytes: 4096, pidsLimit: 16 } });

test('Docker executes all languages and reports peak memory when the host exposes it', { skip: !enabled }, async () => {
  const cases = {
    python3: 'print(int(input()) * 2)',
    javascript: 'console.log(Number(require("node:fs").readFileSync(0, "utf8")) * 2)',
    cpp17: '#include <iostream>\nint main(){int n;std::cin>>n;std::cout<<n*2;}',
    c11: '#include <stdio.h>\nint main(void){int n;scanf("%d",&n);printf("%d",n*2);}',
    cpp20: '#include <iostream>\nstatic_assert(__cplusplus >= 202002L);\nint main(){int n;std::cin>>n;std::cout<<n*2;}',
    ruby: 'puts Integer(gets) * 2',
    lua54: 'print(io.read("*n") * 2)',
  };
  for (const [language, code] of Object.entries(cases)) {
    const result = await run(language as SupportedLanguage, code);
    assert.equal(result.resultType, 'OK');
    assert.equal(result.stdout.trim(), '18');
    assert.ok(result.memoryUsedKb === null || result.memoryUsedKb > 0);
  }
});

test('Docker classifies syntax, time, memory, and output failures', { skip: !enabled }, async () => {
  assert.equal((await run('cpp17', 'int main( {')).resultType, 'COMPILE_ERROR');
  assert.equal((await run('javascript', 'let = ;')).resultType, 'COMPILE_ERROR');
  assert.equal((await run('ruby', 'def')).resultType, 'COMPILE_ERROR');
  assert.equal((await run('lua54', 'local =')).resultType, 'COMPILE_ERROR');
  assert.equal((await run('python3', 'raise ValueError("demo")')).resultType, 'RUNTIME_ERROR');
  assert.equal((await run('python3', 'import time; time.sleep(3)', 64, 300)).resultType, 'TIME_LIMIT_EXCEEDED');
  assert.equal((await run('python3', 'print("x" * 100000)')).resultType, 'OUTPUT_LIMIT_EXCEEDED');
  assert.equal((await run('python3', 'x = bytearray(128 * 1024 * 1024)', 48)).resultType, 'MEMORY_LIMIT_EXCEEDED');
});

test('Docker uses a non-root user, private network namespace and read-only application root', { skip: !enabled }, async () => {
  const result = await run('python3', `import os, socket
print(os.getuid())
print(','.join(name for _, name in socket.if_nameindex()))
print(os.access('/opt/codepath', os.W_OK))
print(os.path.exists('/var/run/docker.sock'))`);
  assert.equal(result.resultType, 'OK');
  assert.deepEqual(result.stdout.trim().split('\n'), ['10001', 'lo', 'False', 'False']);
});
