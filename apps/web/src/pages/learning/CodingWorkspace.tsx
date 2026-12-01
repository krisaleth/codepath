import { lazy, Suspense, useId, useState } from 'react';
import { EditorSkeleton, Skeleton, SkeletonRegion } from '../../components/common/Skeleton';
import { Code2, FileText, FlaskConical, History, Play, RotateCcw, Send, SquareTerminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { apiErrorMessage } from '../../api/client';
import { codeVerdicts, editorLanguageFor, languageName } from '../../api/code';
import type { CodeRunResult } from '../../api/code';
import { useAuth } from '../../context/AuthContext';
import { inputClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import { CodingProblem } from './CodingProblem';
import { CodeSubmissionHistory, useCodeSubmissions } from './CodeSubmissions';
import { learningApi } from './learning-api';
import type { LearningLesson, LearningProgress } from './learning-api';

const CodeEditor = lazy(async () => ({ default: (await import('../../components/common/CodeEditorStub')).CodeEditorStub }));
const readingTabs = [
  { id: 'problem', label: 'Đề bài', icon: FileText }, { id: 'history', label: 'Lịch sử nộp', icon: History },
] as const;
const consoleTabs = [
  { id: 'cases', label: 'Test case', icon: FlaskConical }, { id: 'result', label: 'Kết quả chạy', icon: SquareTerminal },
] as const;
const workspaceGrid = 'grid min-w-0 gap-3 rounded-2xl border border-slate-200 bg-slate-100 p-2 sm:p-3 lg:h-[clamp(39rem,76dvh,55rem)] lg:grid-cols-[minmax(19rem,0.86fr)_minmax(0,1.14fr)]';
const editorColumn = 'grid min-h-0 min-w-0 gap-3 lg:grid-rows-[minmax(0,1fr)_minmax(12rem,0.62fr)]';
const card = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white';
const tabsBar = 'flex shrink-0 gap-1 border-b border-slate-200 bg-slate-50 p-1.5';
const tabPanel = 'min-h-0 flex-1 overflow-auto p-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 sm:p-5';
const editorToolbar = 'flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2';
const editorBody = 'h-[20rem] bg-[#1e1e1e] lg:h-auto lg:min-h-0 lg:flex-1';
const editorActions = 'flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 px-3 py-2';
const outputGrid = 'grid gap-3 sm:grid-cols-2';

export function CodingWorkspaceSkeleton() {
  return <SkeletonRegion label="Đang tải bài tập code">
    <div className={workspaceGrid} aria-hidden="true">
      <div className={card}>
        <div className={tabsBar}>
          <Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-28" />
        </div>
        <div className={`${tabPanel} space-y-5`}>
          <div className="flex gap-4"><Skeleton className="h-5 w-20" /><Skeleton className="h-5 w-20" /></div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-2/3" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-6 w-14" />
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="border-b border-slate-200 bg-slate-50 px-3 py-2"><Skeleton className="h-5 w-16" /></div>
              <div className="space-y-3 p-3">
                {[0, 1].map((index) => <div key={index} className="space-y-1">
                  <Skeleton className="h-5 w-24" /><Skeleton className="h-9 w-full" />
                </div>)}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className={editorColumn}>
        <div className={card}>
          <div className={editorToolbar}>
            <Skeleton className="h-5 w-20" />
            <div className="flex gap-2"><Skeleton className="h-[2.125rem] w-24" /><Skeleton className="size-[2.125rem]" /></div>
          </div>
          <div className={editorBody}><EditorSkeleton height="100%" /></div>
          <div className={editorActions}><Skeleton className="h-10 w-24" /><Skeleton className="h-10 w-24" /></div>
        </div>
        <div className={card}>
          <div className={tabsBar}><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-32" /></div>
          <div className={`${tabPanel} space-y-3`}>
            <div className="flex gap-2"><Skeleton className="h-[1.875rem] w-16" /><Skeleton className="h-[1.875rem] w-16" /></div>
            <div className={outputGrid}>
              {[0, 1].map((index) => <div key={index} className="space-y-1">
                <Skeleton className="h-4 w-24" /><Skeleton className="h-9 w-full" />
              </div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  </SkeletonRegion>;
}

function WorkspaceTabs<T extends string>({ prefix, label, tabs, selected, onChange }: {
  prefix: string; label: string; tabs: readonly { id: T; label: string; icon: LucideIcon }[];
  selected: T; onChange: (id: T) => void;
}) {
  return <div role="tablist" aria-label={label} className={tabsBar}>
    {tabs.map(({ id, label, icon: Icon }, index) => <button key={id} type="button" role="tab" id={`${prefix}-${id}-tab`}
      aria-controls={`${prefix}-${id}`} aria-selected={selected === id} tabIndex={selected === id ? 0 : -1}
      onClick={() => onChange(id)} onKeyDown={(event) => {
        const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1)
          : direction ? tabs[(index + direction + tabs.length) % tabs.length] : undefined;
        if (!next) return;
        event.preventDefault();
        onChange(next.id);
        document.getElementById(`${prefix}-${next.id}-tab`)?.focus();
      }}
      className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 aria-selected:bg-white aria-selected:text-brand-700 aria-selected:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
      <Icon size={16} aria-hidden="true" />{label}
    </button>)}
  </div>;
}

function CodeValue({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0">
    <p className="mb-1 text-xs font-medium text-slate-600">{label}</p>
    <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-slate-100 p-2.5 text-xs text-slate-900">{value || '(trống)'}</pre>
  </div>;
}

type RunOutput = { result: CodeRunResult; sourceLabel: string; expectedOutput?: string };

function RunResultSkeleton({ withExpected }: { withExpected: boolean }) {
  return <SkeletonRegion label="Đang chờ kết quả chạy thử">
    <div className="space-y-3">
      <div className="flex justify-between gap-4 rounded-lg bg-slate-100 px-3 py-2">
        <Skeleton className="h-5 w-32" /><Skeleton className="h-4 w-20" />
      </div>
      <div className={outputGrid}>
        {(withExpected ? [0, 1] : [0]).map((index) => <div key={index} className="space-y-1">
          <Skeleton className="h-4 w-28" /><Skeleton className="h-9 w-full" />
        </div>)}
      </div>
    </div>
  </SkeletonRegion>;
}

function RunResult({ output }: { output: RunOutput }) {
  const { result, sourceLabel, expectedOutput } = output;
  const matches = result.resultType === 'OK' && result.passed === true;
  const differs = result.resultType === 'OK' && result.passed === false;
  const color = matches ? 'bg-emerald-50 text-emerald-900' : differs || result.resultType !== 'OK'
    ? 'bg-red-50 text-red-900' : 'bg-slate-100 text-slate-900';
  return <div className="space-y-3 text-sm">
    <div role="status" className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg px-3 py-2 ${color}`}>
      <strong>{matches ? 'Khớp đầu ra của ví dụ' : codeVerdicts[differs ? 'WRONG_ANSWER' : result.resultType]}</strong>
      <span className="text-xs">{sourceLabel} · {result.executionTimeMs} ms{result.memoryUsedKb != null && ` · ${result.memoryUsedKb.toLocaleString('vi-VN')} KiB RAM đỉnh`}</span>
    </div>
    <div className={outputGrid}>
      {(result.stdout || result.resultType === 'OK') && <CodeValue label="Đầu ra thực tế" value={result.stdout} />}
      {expectedOutput !== undefined && <CodeValue label="Đầu ra mong đợi" value={expectedOutput} />}
    </div>
    {result.stderr && <CodeValue label="Thông báo từ chương trình" value={result.stderr} />}
  </div>;
}

export function CodingWorkspace({ courseId, lesson, reload, bestScore, onProgress }: {
  courseId: string; lesson: Extract<LearningLesson, { type: 'CODING' }>; reload: () => void;
  bestScore?: number; onProgress: (progress: LearningProgress) => void;
}) {
  const { user } = useAuth();
  const storageKey = `codepath:draft:${user?.id}:${courseId}:${lesson.id}`;
  const prefix = useId();
  const [readingTab, setReadingTab] = useState<'problem' | 'history'>('problem');
  const [consoleTab, setConsoleTab] = useState<'cases' | 'result'>('cases');
  const [language, setLanguage] = useState(lesson.languages[0].language);
  const [drafts, setDrafts] = useState(() => Object.fromEntries(lesson.languages.map(({ language: id, starterCode }) => {
    try { return [id, localStorage.getItem(`${storageKey}:${id}`) ?? starterCode]; }
    catch { return [id, starterCode]; }
  })));
  const selectedLanguage = lesson.languages.find((option) => option.language === language)!;
  const { starterCode } = selectedLanguage;
  const code = drafts[language];
  const [stdin, setStdin] = useState('');
  const [exampleIndex, setExampleIndex] = useState<number | null>(lesson.examples.length ? 0 : null);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<RunOutput>();
  const [runError, setRunError] = useState('');
  const [outdated, setOutdated] = useState(false);
  const example = exampleIndex === null ? undefined : lesson.examples[exampleIndex];
  const submissions = useCodeSubmissions({ courseId, lessonId: lesson.id, revision: lesson.revision, language, code,
    disabled: running || outdated, onProgress });
  const busy = running || submissions.submitting;
  const canRun = !busy && !outdated && !submissions.outdated && Boolean(code.trim());

  function updateDraft(value: string) {
    setDrafts((current) => ({ ...current, [language]: value }));
    try {
      if (value === starterCode) localStorage.removeItem(`${storageKey}:${language}`);
      else localStorage.setItem(`${storageKey}:${language}`, value);
    } catch {}
  }

  async function run() {
    if (!canRun) return;
    setConsoleTab('result');
    setRunning(true);
    setOutput(undefined);
    setRunError('');
    try {
      const result = await learningApi<CodeRunResult>(`/learning/courses/${courseId}/lessons/${lesson.id}/run`, 'POST', {
        language, revision: lesson.revision, code, ...(exampleIndex === null ? { stdin } : { exampleIndex }),
      });
      setOutput({ result, sourceLabel: exampleIndex === null ? 'Đầu vào tự nhập' : `Ví dụ ${exampleIndex + 1}`,
        expectedOutput: example?.expectedOutput });
    } catch (cause) {
      setRunError(apiErrorMessage(cause));
      setOutdated((cause as { code?: string }).code === 'CODING_LESSON_UPDATED');
    } finally {
      setRunning(false);
    }
  }

  async function submit() {
    if (await submissions.submit()) {
      setReadingTab('history');
      document.getElementById(`${prefix}-history-tab`)?.focus();
    }
  }

  const caseButton = 'whitespace-nowrap rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 aria-pressed:border-brand-100 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 disabled:opacity-50';

  return <div className={workspaceGrid}>
    <section aria-label="Đề bài và lịch sử nộp" className={card}>
      <WorkspaceTabs prefix={prefix} label="Thông tin bài lập trình" tabs={readingTabs} selected={readingTab} onChange={setReadingTab} />
      <div id={`${prefix}-problem`} role="tabpanel" aria-labelledby={`${prefix}-problem-tab`} hidden={readingTab !== 'problem'} tabIndex={0} className={tabPanel}>
        <CodingProblem lesson={lesson} />
      </div>
      <div id={`${prefix}-history`} role="tabpanel" aria-labelledby={`${prefix}-history-tab`} hidden={readingTab !== 'history'} tabIndex={0} className={tabPanel}>
        <CodeSubmissionHistory submissions={submissions} bestScore={bestScore} />
      </div>
    </section>
    <div className={editorColumn}>
      <section aria-labelledby={`${prefix}-editor`} className={card}>
        <div className={editorToolbar}>
          <h2 id={`${prefix}-editor`} className="flex items-center gap-2 text-sm font-semibold"><Code2 size={17} aria-hidden="true" className="text-brand-600" />Soạn mã</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Ngôn ngữ lập trình" value={language} disabled={busy}
              onChange={(event) => {
                setLanguage(event.target.value);
                setOutput(undefined);
                setRunError('');
                setConsoleTab('cases');
              }} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 disabled:opacity-50">
              {lesson.languages.map(({ language: id, name }) => <option key={id} value={id}>{languageName(id, name)}</option>)}
            </select>
            <button type="button" aria-label="Khôi phục mã khởi tạo" title="Khôi phục mã khởi tạo"
              className="rounded-md border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              disabled={busy || code === starterCode} onClick={() => updateDraft(starterCode)}><RotateCcw size={16} aria-hidden="true" /></button>
          </div>
        </div>
        <div className={editorBody}>
          <Suspense fallback={<EditorSkeleton height="100%" />}>
            <CodeEditor value={code} language={editorLanguageFor(language, selectedLanguage.editorLanguage)} ariaLabel={`Mã ${languageName(language, selectedLanguage.name)}`}
              height="100%" className="" readOnly={busy} onChange={(value) => updateDraft(value ?? '')} />
          </Suspense>
        </div>
        <div className={editorActions}>
          {submissions.submitError && <p role="alert" className="w-full whitespace-pre-line text-sm text-red-700">{submissions.submitError}</p>}
          {(outdated || submissions.outdated) && <button type="button" className={`${secondaryButton} mr-auto`} onClick={reload}>Tải lại bài tập</button>}
          <button type="button" className={secondaryButton} disabled={!canRun} onClick={() => void run()}>
            <Play size={16} aria-hidden="true" />{running ? 'Đang chạy…' : 'Chạy thử'}
          </button>
          <button type="button" className={primaryButton} disabled={!submissions.canSubmit} onClick={() => void submit()}>
            <Send size={15} aria-hidden="true" />{submissions.submitting ? 'Đang nộp…' : 'Nộp bài'}
          </button>
        </div>
      </section>
      <section aria-label="Kiểm thử chương trình" className={card}>
        <WorkspaceTabs prefix={prefix} label="Kiểm thử chương trình" tabs={consoleTabs} selected={consoleTab} onChange={setConsoleTab} />
        <div id={`${prefix}-cases`} role="tabpanel" aria-labelledby={`${prefix}-cases-tab`} hidden={consoleTab !== 'cases'} tabIndex={0} className={`${tabPanel} space-y-3`}>
          <div role="group" aria-label="Chọn dữ liệu đầu vào" className="flex flex-wrap gap-2">
            {lesson.examples.map((_, index) => <button key={index} type="button" className={caseButton} disabled={busy}
              aria-pressed={exampleIndex === index} onClick={() => setExampleIndex(index)}>Ví dụ {index + 1}</button>)}
            <button type="button" className={caseButton} disabled={busy} aria-pressed={exampleIndex === null}
              onClick={() => setExampleIndex(null)}>Tự nhập</button>
          </div>
          {example ? <div className={outputGrid}>
            <CodeValue label="Đầu vào" value={example.input} /><CodeValue label="Đầu ra mong đợi" value={example.expectedOutput} />
          </div> : <label className="block text-sm font-medium text-slate-700">Dữ liệu đầu vào (stdin)
            <textarea className={`${inputClass} font-mono`} rows={3} value={stdin} disabled={busy}
              onChange={(event) => setStdin(event.target.value)} />
          </label>}
        </div>
        <div id={`${prefix}-result`} role="tabpanel" aria-labelledby={`${prefix}-result-tab`} hidden={consoleTab !== 'result'} tabIndex={0} className={tabPanel}>
          {runError && <p role="alert" className="whitespace-pre-line text-sm text-red-700">{runError}</p>}
          {output && <RunResult output={output} />}
          {running && <RunResultSkeleton withExpected={example !== undefined} />}
          {!output && !runError && !running && <p className="text-sm text-slate-600">Chạy thử để xem đầu ra của chương trình.</p>}
        </div>
      </section>
    </div>
  </div>;
}
