import type { LanguageCode } from '../pages/instructor/instructor-api';

const builtinLanguages = new Map([
  ['python3', { name: 'Python 3', editorLanguage: 'python' }],
  ['javascript', { name: 'JavaScript', editorLanguage: 'javascript' }],
  ['cpp17', { name: 'C++17', editorLanguage: 'cpp' }],
]);

export function languageName(id: string, name?: string) {
  return name ?? builtinLanguages.get(id)?.name ?? id;
}

export function editorLanguageFor(id: string, editorLanguage?: string) {
  return editorLanguage ?? builtinLanguages.get(id)?.editorLanguage ?? 'plaintext';
}
export const codeVerdicts = {
  OK: 'Chạy xong',
  WRONG_ANSWER: 'Đầu ra khác kết quả mong đợi',
  COMPILE_ERROR: 'Lỗi cú pháp hoặc biên dịch',
  RUNTIME_ERROR: 'Lỗi khi chạy',
  TIME_LIMIT_EXCEEDED: 'Quá thời gian',
  MEMORY_LIMIT_EXCEEDED: 'Vượt giới hạn bộ nhớ',
  OUTPUT_LIMIT_EXCEEDED: 'Đầu ra quá lớn',
} as const;

export type CodeRunResult = {
  resultType: Exclude<keyof typeof codeVerdicts, 'WRONG_ANSWER'>;
  stdout: string;
  stderr: string;
  executionTimeMs: number;
  memoryUsedKb: number | null;
  passed?: boolean;
};

export type ReferenceCheckResult = { checked: number; total: number } & (
  { passed: true } | { passed: false; failure: { testNumber: number; language?: LanguageCode['language']; resultType: Exclude<keyof typeof codeVerdicts, 'OK'> } }
);
