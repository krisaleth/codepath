import { z } from 'zod';
import { isStaticRuntime, judge0LanguageId, judge0RuntimePattern, languageRuntimes, runtimeIds, runtimeMinimumMemory } from '@codepath/sandbox-runner';
import type { Judge0Runtime, SupportedLanguage } from '@codepath/sandbox-runner';
import { env } from '../../config/env.js';

export const builtinLanguageIds = ['python3', 'javascript', 'cpp17'] as const;
export type BuiltinLanguageId = typeof builtinLanguageIds[number];
export const languageIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, 'Mã ngôn ngữ cần có 1–32 ký tự gồm chữ thường, số và dấu gạch ngang.');
export type LanguageId = z.infer<typeof languageIdSchema>;
export const registerLanguageSchema = z.object({
  id: languageIdSchema,
  name: z.string().trim().min(1, 'Vui lòng nhập tên ngôn ngữ.').max(80),
  runtime: z.union([z.enum(runtimeIds), z.string().regex(judge0RuntimePattern).transform((value) => value as Judge0Runtime)]),
}).strict();

export function isBuiltinLanguage(id: LanguageId): id is BuiltinLanguageId {
  return builtinLanguageIds.some((builtin) => builtin === id);
}

export function runtimeAvailable(runtime: SupportedLanguage) {
  return !judge0LanguageId(runtime) || env.JUDGE0_ENABLED;
}

const editorLanguages = new Map(Object.entries({
  Assembly: 'asm', Bash: 'shell', Basic: 'vb', C: 'c', 'C++': 'cpp', 'C#': 'csharp', D: 'd', Dart: 'dart',
  Elixir: 'elixir', Erlang: 'erlang', Go: 'go', Haskell: 'haskell', Java: 'java', JavaScript: 'javascript',
  Kotlin: 'kotlin', Lua: 'lua', ObjectiveC: 'objective-c', OCaml: 'ocaml', Pascal: 'pascal', PHP: 'php',
  Perl: 'perl', Python: 'python', R: 'r', Ruby: 'ruby', Rust: 'rust', Scala: 'scala', Swift: 'swift', TypeScript: 'typescript',
}));

export function runtimeDetails(runtime: SupportedLanguage, judge0Name?: string) {
  const source = judge0LanguageId(runtime) ? 'judge0' as const : 'docker' as const;
  if (isStaticRuntime(runtime)) {
    const { name, editorLanguage, minimumMemoryMb } = languageRuntimes[runtime];
    return { runtimeName: name, editorLanguage, minimumMemoryMb, source };
  }
  const family = judge0Name?.split(' (')[0];
  return { runtimeName: judge0Name ?? runtime, editorLanguage: editorLanguages.get(family ?? '') ?? 'plaintext',
    minimumMemoryMb: runtimeMinimumMemory(runtime), source };
}

export const sandboxLimits = {
  maxCodeBytes: 65_536,
  outputLimitBytes: 65_536,
  defaultTimeLimitMs: 2_000,
  maxTimeLimitMs: 10_000,
  defaultMemoryMb: 256,
  maxMemoryMb: 512,
};
