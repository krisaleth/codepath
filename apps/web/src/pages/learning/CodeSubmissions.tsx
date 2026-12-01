import { useEffect, useRef, useState } from 'react';
import { Skeleton, SkeletonRegion } from '../../components/common/Skeleton';
import { apiErrorMessage } from '../../api/client';
import { codeVerdicts, languageName } from '../../api/code';
import type { LanguageCode } from '../instructor/instructor-api';
import { secondaryButton } from '../instructor/course-fields';
import { formatScore, learningApi } from './learning-api';
import type { LearningProgress } from './learning-api';

const verdictLabels = {
  ...codeVerdicts, ACCEPTED: 'Đạt tất cả test case', PARTIAL: 'Đúng một phần', INTERNAL_ERROR: 'Lỗi hệ thống chấm bài',
};
const statusLabels = { QUEUED: 'Đang chờ chấm', RUNNING: 'Đang chấm', COMPLETED: 'Đã chấm' };

type Submission = {
  id: string; status: keyof typeof statusLabels; verdict: Exclude<keyof typeof verdictLabels, 'OK'> | null;
  score: number | null; maxScore: number; createdAt: string; language: LanguageCode['language']; name?: string;
};
type ResultTest = { number: number; passed: boolean } & (
  { isHidden: true } | { isHidden: false; input: string; expectedOutput: string; stdout: string; stderr: string; outputTruncated: boolean }
);
type SubmissionDetail = Submission & { code: string; tests?: ResultTest[]; progress?: LearningProgress | null };
type HistoryPage = { items: Submission[]; total: number; nextCursor: string | null };

function status(submission: Submission) {
  return submission.verdict ? verdictLabels[submission.verdict] : statusLabels[submission.status];
}

const submissionRow = 'flex w-full flex-wrap justify-between gap-2 px-3 py-2.5';
const testResultCard = 'rounded-lg border border-gray-200 p-3';

function SubmissionDetailSkeleton() {
  return <SkeletonRegion label="Đang tải chi tiết bài nộp">
    <div className="space-y-2">
      {[0, 1].map((index) => <div key={index} className={`${testResultCard} flex justify-between gap-2`}>
        <Skeleton className="h-5 w-32" /><Skeleton className="h-5 w-12" />
      </div>)}
      <Skeleton className="h-5 w-24" />
    </div>
  </SkeletonRegion>;
}

function TestResults({ tests }: { tests: ResultTest[] }) {
  if (!tests.length) return null;
  return <ul className="max-h-[28rem] space-y-2 overflow-y-auto">
    {tests.map((test) => <li key={test.number} className={testResultCard}>
      <div className="flex flex-wrap justify-between gap-2">
        <span>Test case {test.number}{test.isHidden ? ' · Ẩn' : ' · Công khai'}</span>
        <strong className={test.passed ? 'text-emerald-800' : 'text-red-800'}>{test.passed ? 'Đạt' : 'Chưa đạt'}</strong>
      </div>
      {!test.isHidden && <details className="mt-2">
        <summary className="cursor-pointer font-medium text-brand-700">Xem đầu vào và đầu ra</summary>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {[['Đầu vào', test.input], ['Đầu ra mong đợi', test.expectedOutput], ['Đầu ra thực tế', test.stdout],
            ...(test.stderr ? [['Thông báo từ chương trình', test.stderr]] : [])].map(([label, value]) => <div className="min-w-0" key={label}>
            <dt className="mb-1 font-medium">{label}</dt>
            <dd><pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-gray-100 p-2">{value || '(trống)'}</pre></dd>
          </div>)}
        </dl>
        {test.outputTruncated && <p className="mt-2 text-gray-600">Đầu ra hiển thị đã được rút gọn.</p>}
      </details>}
    </li>)}
  </ul>;
}

const emptyHistory: HistoryPage = { items: [], total: 0, nextCursor: null };
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export function useCodeSubmissions({ courseId, lessonId, revision, language, code, disabled, onProgress }: {
  courseId: string; lessonId: string; revision: string; language: LanguageCode['language']; code: string; disabled: boolean;
  onProgress: (progress: LearningProgress) => void;
}) {
  const path = `/learning/courses/${courseId}/lessons/${lessonId}/submissions`;
  const [history, setHistory] = useState<HistoryPage>(emptyHistory);
  const [selectedId, setSelectedId] = useState<string>();
  const [detail, setDetail] = useState<SubmissionDetail>();
  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [submitError, setSubmitError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [pollError, setPollError] = useState('');
  const [pollVersion, setPollVersion] = useState(0);
  const [outdated, setOutdated] = useState(false);
  const pending = useRef<{ code: string; language: LanguageCode['language']; id: string }>();
  const updateProgress = useRef(onProgress);
  useEffect(() => { updateProgress.current = onProgress; }, [onProgress]);

  useEffect(() => {
    let active = true;
    learningApi<HistoryPage>(path).then((page) => {
      if (!active) return;
      setHistory(page);
      setSelectedId((current) => current ?? page.items[0]?.id);
    }).catch((error: unknown) => {
      if (active) setHistoryError(apiErrorMessage(error));
    }).finally(() => { if (active) setLoadingHistory(false); });
    return () => { active = false; };
  }, [path]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let retries = 0;
    setPollError('');
    async function poll() {
      try {
        const item = await learningApi<SubmissionDetail>(`${path}/${selectedId}`);
        if (!active) return;
        retries = 0;
        setDetail(item);
        setPollError('');
        const { status, verdict, score } = item;
        setHistory((current) => ({ ...current, items: current.items.map((row) =>
          row.id === item.id ? { ...row, status, verdict, score } : row) }));
        if (item.status !== 'COMPLETED') timer = setTimeout(() => void poll(), 1500);
        else if (item.progress) updateProgress.current(item.progress);
      } catch (error) {
        if (!active) return;
        setPollError(apiErrorMessage(error));
        const httpStatus = (error as { status?: number }).status;
        if ((!httpStatus || httpStatus === 429 || httpStatus >= 500) && retries < 3) {
          retries++;
          timer = setTimeout(() => void poll(), retries * 2_000);
        }
      }
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [path, selectedId, pollVersion]);

  const canSubmit = !disabled && !submitting && !loadingHistory && !outdated && Boolean(code.trim());

  async function submit() {
    if (!canSubmit) return false;
    if (!pending.current || pending.current.code !== code || pending.current.language !== language) {
      pending.current = { code, language, id: crypto.randomUUID() };
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const item = await learningApi<Submission>(path, 'POST', {
        submissionId: pending.current.id, language, revision, code,
      });
      pending.current = undefined;
      setHistory((current) => ({ ...current, items: [item, ...current.items.filter(({ id }) => id !== item.id)],
        total: current.total + (current.items.some(({ id }) => id === item.id) ? 0 : 1) }));
      setSelectedId(item.id);
      setDetail(undefined);
      setPollVersion((value) => value + 1);
      return true;
    } catch (error) {
      setSubmitError(apiErrorMessage(error));
      setOutdated((error as { code?: string }).code === 'CODING_LESSON_UPDATED');
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function loadMore() {
    if (!history.nextCursor || loadingHistory) return;
    setLoadingHistory(true);
    setHistoryError('');
    try {
      const page = await learningApi<HistoryPage>(`${path}?after=${encodeURIComponent(history.nextCursor)}`);
      setHistory((current) => ({ ...page, items: [...current.items, ...page.items.filter((item) =>
        !current.items.some(({ id }) => id === item.id))] }));
    } catch (error) {
      setHistoryError(apiErrorMessage(error));
    } finally {
      setLoadingHistory(false);
    }
  }

  return {
    history, selectedId, setSelectedId, detail, loadingHistory, historyError, loadMore,
    pollError, retryResult: () => setPollVersion((value) => value + 1), canSubmit, submitting, submit, submitError, outdated,
  };
}

export function CodeSubmissionHistory({ submissions, bestScore }: {
  submissions: ReturnType<typeof useCodeSubmissions>; bestScore?: number;
}) {
  const { history, selectedId, setSelectedId, detail, loadingHistory, historyError, loadMore, pollError, retryResult } = submissions;
  const selected = detail?.id === selectedId ? detail : undefined;
  const waiting = history.items.find(({ id }) => id === selectedId);
  const caption = selected ?? waiting;
  const colors = caption?.verdict === 'ACCEPTED' ? 'bg-emerald-50 text-emerald-900'
    : caption?.verdict === 'PARTIAL' ? 'bg-amber-50 text-amber-900'
      : caption?.verdict ? 'bg-red-50 text-red-900' : 'bg-gray-100 text-gray-800';
  const waitingForHistory = loadingHistory && !history.items.length;

  return <div className="min-w-0 space-y-4 text-sm">
    <div className="flex flex-wrap justify-between gap-2 text-gray-600">
      {waitingForHistory ? <Skeleton className="h-5 w-20" /> : <span>{history.total} lần nộp</span>}
      {bestScore !== undefined && <span>Điểm cao nhất <strong className="text-gray-900">{formatScore(bestScore)}</strong></span>}
    </div>
    {!history.items.length && !loadingHistory && !historyError && <p role="status" className="text-gray-600">Bạn chưa nộp bài này.</p>}
    {loadingHistory && <span role="status" className="sr-only">Đang tải lịch sử nộp bài</span>}
    {(history.items.length > 0 || loadingHistory) && <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
      {history.items.map((item) => <li key={item.id}>
        <button type="button" aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)}
          className={`${submissionRow} text-left hover:bg-slate-50 aria-pressed:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500`}>
          <span className="min-w-0"><span className="block font-semibold">{status(item)}</span>
            <span className="text-xs text-gray-600">{languageName(item.language, item.name)} · {dateFormat.format(new Date(item.createdAt))}</span></span>
          {item.score !== null && <span className="font-medium tabular-nums">{formatScore(item.score)}/{formatScore(item.maxScore)}</span>}
        </button>
      </li>)}
      {loadingHistory && (waitingForHistory ? [0, 1, 2] : [0]).map((index) => <li key={index} aria-hidden="true" className={submissionRow}>
        <div className="space-y-1">
          <Skeleton className="h-5 w-28" /><Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-5 w-12" />
      </li>)}
    </ul>}
    {history.nextCursor && <button type="button" className={secondaryButton} disabled={loadingHistory}
      onClick={() => void loadMore()}>Xem thêm bài cũ</button>}
    {historyError && <p role="alert" className="text-red-700">{historyError}</p>}
    {caption && <p role="status" className={`rounded-lg px-3 py-2 font-semibold ${colors}`}>
      {status(caption)}{caption.score !== null && ` · ${formatScore(caption.score)}/${formatScore(caption.maxScore)} điểm`}
    </p>}
    {pollError && <div className="space-y-2">
      <p role="alert" className="text-red-700">{pollError}</p>
      <button type="button" className={secondaryButton} onClick={retryResult}>Tải lại kết quả</button>
    </div>}
    {selectedId && !selected && !pollError && <SubmissionDetailSkeleton />}
    {selected?.tests && <TestResults tests={selected.tests} />}
    {selected && <details>
      <summary className="cursor-pointer font-medium text-brand-700">Mã đã nộp</summary>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-gray-100 p-3">{selected.code}</pre>
    </details>}
  </div>;
}
