import { setTimeout as wait } from 'node:timers/promises';
import type { SupportedLanguage } from '@codepath/sandbox-runner';
import { outputsMatch, runCode } from '../sandbox/code-sandbox.js';
import type { LanguageId } from '../catalog/catalog.config.js';
import { runtimeForLanguage } from '../catalog/catalog.service.js';
import type { Grade, GradingSnapshot, TestOutcome, Verdict } from './submissions.js';

export const internalGrade: Grade = { verdict: 'INTERNAL_ERROR', score: null, tests: [] };

async function runTest(language: SupportedLanguage, code: string, stdin: string, snapshot: GradingSnapshot, deadline: number) {
  for (const delay of [0, 500, 2_000, 7_500]) {
    if (deadline - Date.now() <= delay) break;
    if (delay) await wait(delay);
    try {
      return await runCode(language, code, stdin, snapshot, deadline - Date.now());
    } catch {
      // The gateway may be briefly busy or unavailable. Bound retries by the submission deadline.
    }
  }
}

export async function gradeCode(language: LanguageId, code: string, snapshot: GradingSnapshot, deadline: number): Promise<Grade> {
  const runtime = await runtimeForLanguage(language);
  let score = 0;
  let firstFailure: Verdict | undefined;
  let passedCount = 0;
  let outputBudget = 128 * 1024;
  const tests: TestOutcome[] = [];

  function clip(output: string) {
    const bytes = Buffer.from(output, 'utf8');
    const length = Math.min(bytes.length, 4096, outputBudget);
    outputBudget -= length;
    return { text: bytes.subarray(0, length).toString('utf8'), truncated: length < bytes.length };
  }

  for (const test of snapshot.testCases) {
    const execution = await runTest(runtime, code, test.input, snapshot, deadline);
    if (!execution || execution.resultType === 'INFRA_ERROR') return internalGrade;
    const { resultType, stdout, stderr } = execution;
    const passed = resultType === 'OK' && outputsMatch(stdout, test.expectedOutput);
    if (passed) {
      score += test.weight;
      passedCount++;
    } else {
      firstFailure ??= resultType === 'OK' ? 'WRONG_ANSWER' : resultType;
    }

    if (test.isHidden) tests.push({ passed });
    else {
      const out = clip(stdout);
      const err = clip(stderr);
      tests.push({ passed, stdout: out.text, stderr: err.text, outputTruncated: out.truncated || err.truncated });
    }
    if (resultType === 'COMPILE_ERROR') return { verdict: 'COMPILE_ERROR', score: 0, tests };
  }

  const verdict = firstFailure === 'WRONG_ANSWER' && passedCount > 0 ? 'PARTIAL' : firstFailure ?? 'ACCEPTED';
  return { verdict, score, tests };
}
