import { Clock3, Cpu } from 'lucide-react';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { languageName } from '../../api/code';
import type { LearningLesson } from './learning-api';

export function CodingProblem({ lesson, showStarterCode = false }: {
  lesson: Extract<LearningLesson, { type: 'CODING' }>; showStarterCode?: boolean;
}) {
  return <div className="min-w-0 space-y-5">
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
      <span className="inline-flex items-center gap-1.5"><Clock3 size={15} aria-hidden="true" />{lesson.timeLimitMs} ms</span>
      <span className="inline-flex items-center gap-1.5"><Cpu size={15} aria-hidden="true" />{lesson.memoryLimitMb} MB</span>
    </div>
    <MarkdownContent value={lesson.problem} />
    {lesson.examples.length > 0 && <section className="space-y-3">
      <h2 className="text-base font-semibold">Ví dụ</h2>
      {lesson.examples.map(({ input, expectedOutput }, index) => <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200" key={index}>
        <h3 className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold">Ví dụ {index + 1}</h3>
        <dl className="grid gap-3 p-3 text-sm">
          <div className="min-w-0"><dt className="mb-1 text-gray-600">Đầu vào</dt><dd><pre className="max-h-48 overflow-auto rounded-md bg-slate-100 p-2.5 text-xs">{input || '(trống)'}</pre></dd></div>
          <div className="min-w-0"><dt className="mb-1 text-gray-600">Đầu ra mong đợi</dt><dd><pre className="max-h-48 overflow-auto rounded-md bg-slate-100 p-2.5 text-xs">{expectedOutput || '(trống)'}</pre></dd></div>
        </dl>
      </div>)}
    </section>}
    {lesson.hint && <details className="rounded-xl border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm font-semibold text-brand-700">Gợi ý</summary>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{lesson.hint}</p>
    </details>}
    {showStarterCode && lesson.languages.map(({ language, starterCode, name }) => <details key={language} className="rounded-xl border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm font-semibold">Mã khởi tạo · {languageName(language, name)}</summary>
      <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-100 p-3 text-sm">{starterCode}</pre>
    </details>)}
  </div>;
}
