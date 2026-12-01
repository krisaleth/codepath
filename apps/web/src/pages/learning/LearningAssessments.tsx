import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { DetailSkeleton, EditorSkeleton, RowsSkeleton } from '../../components/common/Skeleton';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiErrorMessage } from '../../api/client';
import { codeVerdicts, editorLanguageFor, languageName } from '../../api/code';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import type { LanguageCode } from '../instructor/instructor-api';
import { formatScore, learningApi, useLearningData } from './learning-api';

const Editor = lazy(async () => ({ default: (await import('../../components/common/CodeEditorStub')).CodeEditorStub }));
type Language = LanguageCode['language'];
type Assessment = { id: string; title: string; description: string; opensAt: string; closesAt: string;
  durationMinutes: number; attemptLimit: number; attemptsUsed: number; activeId: string | null; latestId: string | null;
  totalScore: number; passingScore: number; bestScore: number | null };
type Answer = { kind: 'QUIZ'; choices: number[] } | { kind: 'CODING'; language: Language; code: string };
type Grade = { points: number; score: number; verdict?: keyof typeof codeVerdicts | 'ACCEPTED' | 'PARTIAL' | 'SKIPPED' | 'INTERNAL_ERROR'; pending?: true; correct?: boolean };
type Item = { id: string; prompt: string; points: number; grade?: Grade } & (
  { kind: 'QUIZ'; choices: string[]; mode: 'SINGLE' | 'MULTIPLE'; correctChoices?: number[]; explanation?: string }
  | { kind: 'CODING'; languages: Omit<LanguageCode, 'referenceSolution'>[] }
);
type Attempt = Assessment & { attemptId: string; status: 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED'; number: number;
  dueAt: number; serverNow: number; score: number | null; items: Item[]; answers: Record<string, Answer>; waitingForRejudge: boolean };
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

function AttemptHistory({ root, assessment }: { root: string; assessment: Assessment }) {
  const [open, setOpen] = useState(false);
  const [after, setAfter] = useState<string>();
  const path = `/learning${root}/${assessment.id}/attempts`;
  const { data, error } = useLearningData<{ items: { attemptId: string; number: number; score: number | null; status: Attempt['status']; startedAt: number }[];
    next: string | null }>(open ? `${path}${after ? `?after=${encodeURIComponent(after)}` : ''}` : null);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)} className="text-sm">
    <summary className="cursor-pointer font-medium text-brand-700">Lịch sử lần làm</summary>
    {error && <ErrorNotice message={error} />}
    {open && !data && !error && <RowsSkeleton label="Đang tải lịch sử lần làm" count={2} className="mt-2" />}
    {data && <div className="mt-2 space-y-2">
      <ul className="space-y-2">{data.items.map((item) => <li key={item.attemptId}>
        <Link className="font-medium text-brand-700 hover:underline" to={`${root}/${assessment.id}/attempts/${item.attemptId}`}>
          Lần {item.number} · {dateFormat.format(item.startedAt)} · {item.score === null
            ? item.status === 'IN_PROGRESS' ? 'Đang làm' : 'Đang chấm' : `${formatScore(item.score)}/${formatScore(assessment.totalScore)}`}
        </Link>
      </li>)}</ul>
      {after && <button type="button" className={secondaryButton} onClick={() => setAfter(undefined)}>Trang đầu</button>}
      {data.next && <button type="button" className={secondaryButton} onClick={() => setAfter(data.next!)}>Xem lượt cũ hơn</button>}
    </div>}
  </details>;
}

export function LearningAssessments() {
  const { courseId = '' } = useParams();
  const navigate = useNavigate();
  const root = `/courses/${courseId}/assessments`;
  const path = `/learning${root}`;
  const { data, error, refresh } = useLearningData<Assessment[]>(path);
  const [starting, setStarting] = useState<string>();
  const [startError, setStartError] = useState('');

  async function start(id: string) {
    setStarting(id);
    setStartError('');
    try {
      const attempt = await learningApi<Attempt>(`${path}/${id}/start`, 'POST');
      navigate(`${root}/${id}/attempts/${attempt.attemptId}`);
    } catch (cause) {
      setStartError(apiErrorMessage(cause));
      refresh();
    } finally {
      setStarting(undefined);
    }
  }

  return <section className="mx-auto max-w-4xl space-y-4 px-4 py-8">
    <Link className={secondaryButton} to={`/courses/${courseId}`}>Về khóa học</Link>
    <h1 className="text-3xl font-bold">Bài đánh giá</h1>
    {(error || startError) && <ErrorNotice message={error || startError} />}
    {!data && !error && <RowsSkeleton label="Đang tải bài đánh giá" />}
    {data?.length === 0 && <p>Khóa học chưa có bài đánh giá.</p>}
    {data?.map((assessment) => {
      const { id, title, description, opensAt, closesAt, attemptLimit, attemptsUsed, activeId, latestId } = assessment;
      const available = Date.now() >= Date.parse(opensAt) && Date.now() < Date.parse(closesAt) && attemptsUsed < attemptLimit;
      return <article key={id} className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <p className="whitespace-pre-wrap text-sm text-gray-700">{description}</p>}
        <p className="text-sm text-gray-600">{assessment.durationMinutes} phút · Đã dùng {attemptsUsed}/{attemptLimit} lượt
          {assessment.bestScore !== null && ` · Điểm cao nhất ${formatScore(assessment.bestScore)}/${formatScore(assessment.totalScore)}`}</p>
        <p className="text-sm text-gray-600">Mở {dateFormat.format(new Date(opensAt))} · Đóng {dateFormat.format(new Date(closesAt))}</p>
        <div className="flex flex-wrap gap-2">
          {activeId ? <Link className={primaryButton} to={`${root}/${id}/attempts/${activeId}`}>Tiếp tục làm bài</Link>
            : available && <button className={primaryButton} disabled={Boolean(starting)} type="button"
              onClick={() => void start(id)}>{starting === id ? 'Đang bắt đầu…' : 'Bắt đầu làm bài'}</button>}
          {latestId && !activeId && <Link className={secondaryButton} to={`${root}/${id}/attempts/${latestId}`}>Xem lần làm gần nhất</Link>}
        </div>
        {attemptsUsed > 1 && <AttemptHistory root={root} assessment={assessment} />}
      </article>;
    })}
  </section>;
}

function gradeLabel(verdict: NonNullable<Grade['verdict']>) {
  if (verdict === 'ACCEPTED') return 'Đạt toàn bộ test';
  if (verdict === 'PARTIAL') return 'Đúng một phần';
  if (verdict === 'SKIPPED') return 'Bỏ trống';
  if (verdict === 'INTERNAL_ERROR') return 'Đang chờ chấm lại';
  return codeVerdicts[verdict];
}

function AttemptForm({ initial, path }: { initial: Attempt; path: string }) {
  const [attempt, setAttempt] = useState(initial);
  const [answers, setAnswers] = useState(initial.answers);
  const latestAnswers = useRef(initial.answers);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seconds, setSeconds] = useState(Math.max(0, Math.ceil((initial.dueAt - initial.serverNow) / 1000)));
  const delta = useRef(Date.now() - initial.serverNow);
  const dirty = useRef<Record<string, Answer>>({});
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const submittedAtDeadline = useRef(false);
  const editable = attempt.status === 'IN_PROGRESS' && !busy && seconds > 0;

  function save() {
    clearTimeout(timer.current);
    const batch = Object.entries(dirty.current);
    if (!batch.length) return queue.current;
    dirty.current = {};
    setSaving(true);
    queue.current = queue.current.catch(() => {}).then(async () => {
      const statuses = await Promise.allSettled(batch.map(([id, answer]) => learningApi(`${path}/answers/${id}`, 'PUT', answer)));
      statuses.forEach((status, index) => {
        const [id, answer] = batch[index];
        if (status.status === 'rejected' && latestAnswers.current[id] === answer) dirty.current[id] ??= answer;
      });
      const failure = statuses.find(({ status }) => status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
    }).finally(() => setSaving(false));
    return queue.current;
  }

  function update(id: string, answer: Answer) {
    latestAnswers.current = { ...latestAnswers.current, [id]: answer };
    dirty.current[id] = answer;
    setAnswers((previous) => ({ ...previous, [id]: answer }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save().catch((cause) => setError(apiErrorMessage(cause))), 400);
  }

  async function submit(expired = false) {
    if (busy || attempt.status !== 'IN_PROGRESS') return;
    setBusy(true);
    setError('');
    try {
      if (expired) await save().catch(() => {});
      else await save();
      setAttempt(await learningApi<Attempt>(`${path}/submit`, 'POST'));
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (attempt.status !== 'IN_PROGRESS') return;
    const updateClock = () => setSeconds(Math.max(0, Math.ceil((attempt.dueAt - Date.now() + delta.current) / 1000)));
    const tab = () => { if (document.hidden) void learningApi(`${path}/tab-leave`, 'POST').catch(() => {}); };
    const interval = setInterval(updateClock, 250);
    document.addEventListener('visibilitychange', tab);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', tab); };
  }, [attempt.status, attempt.dueAt, path]);

  useEffect(() => {
    if (seconds > 0 || attempt.status !== 'IN_PROGRESS' || submittedAtDeadline.current) return;
    submittedAtDeadline.current = true;
    void submit(true);
  }, [seconds, attempt.status]);

  useEffect(() => {
    if (attempt.status !== 'SUBMITTED') return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await learningApi<Attempt>(path);
        if (!active) return;
        setAttempt(next);
        if (next.status === 'SUBMITTED') timeout = setTimeout(() => void poll(), next.waitingForRejudge ? 8000 : 1800);
      } catch {
        if (active) timeout = setTimeout(() => void poll(), 8000);
      }
    };
    timeout = setTimeout(() => void poll(), 1800);
    return () => { active = false; clearTimeout(timeout); };
  }, [attempt.status, path]);

  useEffect(() => () => { clearTimeout(timer.current); }, []);

  return <div className="space-y-4">
    <header className={`${panelClass} space-y-2`}>
      <h1 className="text-3xl font-bold">{attempt.title}</h1>
      <p className="text-sm text-gray-700">Lần làm {attempt.number}/{attempt.attemptLimit} · Điểm đạt {formatScore(attempt.passingScore)}/{formatScore(attempt.totalScore)}</p>
      {attempt.status === 'IN_PROGRESS' && <p className="font-semibold" role="timer">Còn {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>}
      {attempt.status === 'SUBMITTED' && <p role="status">Đã nộp bài · {attempt.waitingForRejudge ? 'Đang chờ chấm lại' : 'Đang chấm'}</p>}
      {attempt.score !== null && <p role="status" className="font-semibold">{formatScore(attempt.score)}/{formatScore(attempt.totalScore)} điểm
        {' · '}{attempt.score >= attempt.passingScore ? 'Đạt' : 'Chưa đạt'}</p>}
    </header>
    {error && <ErrorNotice message={error} />}
    {attempt.items.map((item, index) => {
      const answer = answers[item.id];
      return <article className={`${panelClass} space-y-3`} key={item.id}>
        <h2 className="font-semibold">{item.kind === 'QUIZ' ? 'Câu hỏi' : 'Bài tập code'} {index + 1}</h2>
        {item.kind === 'QUIZ' ? <>
          <p className="whitespace-pre-wrap">{item.prompt}</p>
          <div className="space-y-2">{item.choices.map((choice, choiceIndex) => {
            const selected = answer?.kind === 'QUIZ' ? answer.choices : [];
            return <label className="flex gap-2 rounded bg-gray-50 p-2 text-sm" key={choiceIndex}>
              <input type={item.mode === 'SINGLE' ? 'radio' : 'checkbox'} name={item.id} disabled={!editable}
                checked={selected.includes(choiceIndex)} onChange={(event) => update(item.id, { kind: 'QUIZ',
                  choices: item.mode === 'SINGLE' ? [choiceIndex] : event.target.checked ? [...selected, choiceIndex] : selected.filter((id) => id !== choiceIndex) })} />
              {choice}
            </label>;
          })}</div>
          {item.correctChoices && <p className="text-sm text-emerald-800">Đáp án đúng · {item.correctChoices.map((choice) => item.choices[choice]).join(', ')}</p>}
          {item.explanation && <p className="text-sm">{item.explanation}</p>}
        </> : <>
          <MarkdownContent value={item.prompt} />
          {(() => {
            const language = answer?.kind === 'CODING' ? answer.language : item.languages[0].language;
            const code = answer?.kind === 'CODING' ? answer.code : item.languages[0].starterCode;
            return <>
              <label className="block text-sm font-medium">Ngôn ngữ lập trình
                <select disabled={!editable} className={inputClass} value={language} onChange={(event) => {
                  const next = item.languages.find((entry) => entry.language === event.target.value)!;
                  update(item.id, { kind: 'CODING', language: next.language, code: next.starterCode });
                }}>{item.languages.map(({ language: id, name }) => <option key={id} value={id}>{languageName(id, name)}</option>)}</select>
              </label>
              <Suspense fallback={<EditorSkeleton height={230} />}>
                <Editor value={code} onChange={(value) => update(item.id, { kind: 'CODING', language, code: value ?? '' })}
                  language={editorLanguageFor(language, item.languages.find((option) => option.language === language)?.editorLanguage)} ariaLabel={`Mã bài ${index + 1}`} readOnly={!editable} height={230} />
              </Suspense>
            </>;
          })()}
        </>}
        {item.grade && <p className="text-sm font-medium text-gray-700">
          {item.grade.pending ? 'Đang chờ chấm' : item.grade.verdict ? gradeLabel(item.grade.verdict) : item.grade.correct ? 'Đúng' : 'Sai'}
          {!item.grade.pending && ` · ${formatScore(item.grade.score)}/${formatScore(item.grade.points)} điểm thành phần`}
        </p>}
      </article>;
    })}
    {attempt.status === 'IN_PROGRESS' && <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={primaryButton} disabled={busy} onClick={() => void submit()}>Nộp bài đánh giá</button>
      <button type="button" className={secondaryButton} disabled={!editable || saving}
        onClick={() => void save().catch((cause) => setError(apiErrorMessage(cause)))}>Lưu nháp</button>
      {saving && <p role="status" className="text-sm text-gray-600">Đang lưu bản nháp…</p>}
    </div>}
  </div>;
}

export function LearningAssessmentAttempt() {
  const { courseId = '', assessmentId = '', attemptId = '' } = useParams();
  const root = `/courses/${courseId}/assessments`;
  const path = `/learning${root}/${assessmentId}/attempts/${attemptId}`;
  const { data, error } = useLearningData<Attempt>(path);
  return <section className="mx-auto max-w-4xl space-y-4 px-4 py-8">
    <Link className={secondaryButton} to={root}>Danh sách bài đánh giá</Link>
    {error && <ErrorNotice message={error} />}
    {!data && !error && <DetailSkeleton label="Đang tải lần làm bài đánh giá" className="min-h-56" />}
    {data && <AttemptForm key={data.attemptId} initial={data} path={path} />}
  </section>;
}
