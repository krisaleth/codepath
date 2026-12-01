import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, CircleAlert, ClipboardCheck, RotateCcw, Send, Target, Trophy, X } from 'lucide-react';
import { apiErrorMessage } from '../../api/client';
import { Skeleton, SkeletonRegion } from '../../components/common/Skeleton';
import { ErrorNotice, primaryButton, secondaryButton } from '../instructor/course-fields';
import { formatScore, learningApi } from './learning-api';
import type { LearningLesson, LearningProgress, QuizResult } from './learning-api';

const layout = 'grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]';
const card = 'min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm';
const questionContent = 'space-y-4 p-4 sm:p-6';
const progressCard = `${card} space-y-4 p-4 lg:sticky lg:top-20 sm:p-5`;
const choiceBase = 'flex min-w-0 items-center gap-3 rounded-xl border p-3 text-sm font-medium transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600 sm:p-4';

export function QuizWorkspaceSkeleton() {
  return <SkeletonRegion label="Đang tải bài trắc nghiệm" className={layout}>
    <div className={`${card} ${questionContent}`}>
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-6 w-4/5" />
      {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-12 w-full rounded-xl" />)}
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-24" /><Skeleton className="ml-auto h-9 w-24" />
      </div>
    </div>
    <div className={progressCard}>
      <Skeleton className="h-5 w-24" /><Skeleton className="h-2 w-full" />
      <div className="flex gap-2">{[0, 1, 2, 3].map((index) => <Skeleton key={index} className="size-10" />)}</div>
      <Skeleton className="h-5 w-32 max-w-full" />
    </div>
  </SkeletonRegion>;
}

export function QuizWorkspace({ lesson, canLearn, courseId, bestScore, onProgress, reload }: {
  lesson: Extract<LearningLesson, { type: 'QUIZ' }>; canLearn: boolean; courseId: string;
  bestScore?: number; onProgress: (progress: LearningProgress) => void; reload: () => void;
}) {
  const emptyAnswers = () => lesson.questions.map(() => [] as number[]);
  const [answers, setAnswers] = useState(emptyAnswers);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [outdated, setOutdated] = useState(false);
  const pending = useRef<{ id: string; selections: string } | null>(null);
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const confirmHeading = useRef<HTMLHeadingElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const focusQuestion = useRef(false);
  const id = useId();
  const total = lesson.questions.length;
  const answered = answers.filter((choices) => choices.length > 0).length;
  const unanswered = total - answered;
  const question = lesson.questions[index];
  const grade = result?.questions[index];

  useEffect(() => {
    if (focusQuestion.current) {
      focusQuestion.current = false;
      questionHeading.current?.focus();
    }
  }, [index]);
  useEffect(() => { if (confirming) confirmHeading.current?.focus(); }, [confirming]);
  useEffect(() => { if (result) resultHeading.current?.focus(); }, [result]);

  function goToQuestion(next: number) {
    if (busy || next < 0 || next >= total) return;
    setConfirming(false);
    if (next === index) questionHeading.current?.focus();
    else {
      focusQuestion.current = true;
      setIndex(next);
    }
  }

  function choose(choice: number, checked: boolean) {
    setConfirming(false);
    setAnswers((current) => current.map((options, position) => {
      if (position !== index) return options;
      if (question.mode === 'SINGLE') return [choice];
      return checked ? [...options, choice].sort((first, second) => first - second) : options.filter((option) => option !== choice);
    }));
  }

  async function submit() {
    if (!canLearn || busy || result || outdated || !total) return;
    const selections = JSON.stringify(answers);
    if (pending.current?.selections !== selections) pending.current = { id: crypto.randomUUID(), selections };
    setConfirming(false);
    setBusy(true);
    setError('');
    try {
      const next = await learningApi<QuizResult>(`/learning/courses/${courseId}/lessons/${lesson.id}/quiz-attempts`, 'POST', {
        attemptId: pending.current.id, revision: lesson.revision, answers,
      });
      setResult(next);
      onProgress(next.progress);
    } catch (cause) {
      setError(apiErrorMessage(cause));
      setOutdated((cause as { code?: string }).code === 'QUIZ_UPDATED');
    } finally {
      setBusy(false);
    }
  }

  function requestSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canLearn || busy || result || outdated || !total) return;
    if (unanswered) setConfirming(true);
    else void submit();
  }

  function restart() {
    setAnswers(emptyAnswers());
    setResult(null);
    pending.current = null;
    goToQuestion(0);
  }

  if (!question) return <p className={`${card} p-4 text-sm text-slate-600`}>Mục học này chưa có câu hỏi.</p>;
  return <form onSubmit={requestSubmit} className="min-w-0 space-y-4">
    {error && <div className="space-y-2">
      <ErrorNotice message={error} />
      {outdated && <button type="button" className={secondaryButton} onClick={reload}>Tải câu hỏi mới</button>}
    </div>}
    {result && <section aria-labelledby={`${id}-result`} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 sm:px-5 ${result.passed
      ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
      <div className="flex min-w-0 items-start gap-3">
        {result.passed ? <CheckCircle2 size={22} aria-hidden="true" className="mt-0.5 shrink-0" /> : <CircleAlert size={22} aria-hidden="true" className="mt-0.5 shrink-0" />}
        <div>
          <h2 id={`${id}-result`} ref={resultHeading} tabIndex={-1} className="scroll-mt-28 text-lg font-bold focus:outline-none">
            {result.passed ? 'Đạt' : 'Chưa đạt'} · {formatScore(result.score)}%
          </h2>
          <p className="text-sm">Đúng {result.correctCount}/{total} câu.</p>
        </div>
      </div>
      <button type="button" className={secondaryButton} onClick={restart}><RotateCcw size={16} aria-hidden="true" /> Làm lại</button>
    </section>}
    <div className={layout}>
      <section className={card} aria-labelledby={`${id}-question`} aria-busy={busy}>
        <div className={questionContent}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-brand-700">Câu {index + 1} / {total}</span>
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              {question.mode === 'SINGLE' ? 'Chọn một đáp án' : 'Chọn tất cả đáp án đúng'}
            </span>
          </div>
          <h2 id={`${id}-question`} ref={questionHeading} tabIndex={-1} className="scroll-mt-28 whitespace-pre-wrap break-words text-lg font-semibold text-slate-950 focus:outline-none sm:text-xl">
            {question.prompt}
          </h2>
          <fieldset disabled={!canLearn || busy || Boolean(result)} className="min-w-0 space-y-2.5">
            <legend className="sr-only">Đáp án cho câu {index + 1}</legend>
            {question.choices.map((choice, position) => {
              const inputId = `${id}-${index}-${position}`;
              const selected = answers[index].includes(position);
              const correct = grade?.correctChoiceIndices.includes(position);
              const incorrect = Boolean(grade && selected && !correct);
              const colors = correct ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                : incorrect ? 'border-red-300 bg-red-50 text-red-950'
                  : selected ? 'border-brand-400 bg-brand-50 text-brand-950'
                    : 'border-slate-200 bg-white text-slate-800 peer-enabled:cursor-pointer peer-enabled:hover:border-brand-300';
              return <div key={inputId}>
                <input id={inputId} aria-label={choice} className="peer sr-only" type={question.mode === 'SINGLE' ? 'radio' : 'checkbox'}
                  name={`${id}-question-${index}`} checked={selected} onChange={(event) => choose(position, event.target.checked)} />
                <label htmlFor={inputId} className={`${choiceBase} ${colors}`}>
                  <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center border border-current/20 bg-white text-xs font-semibold ${question.mode === 'SINGLE' ? 'rounded-full' : 'rounded-md'}`}>
                    {selected && !grade ? <Check size={15} /> : position < 26 ? String.fromCharCode(65 + position) : position + 1}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{choice}</span>
                  {correct && <CheckCircle2 size={19} aria-label="Đáp án đúng" className="shrink-0 text-emerald-700" />}
                  {incorrect && <X size={19} aria-label="Đã chọn sai" className="shrink-0 text-red-700" />}
                </label>
              </div>;
            })}
          </fieldset>
          {grade && <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
            <p className={`font-semibold ${grade.correct ? 'text-emerald-800' : 'text-red-800'}`}>
              {grade.correct ? 'Trả lời đúng' : answers[index].length > 0 ? 'Trả lời sai' : 'Bạn đã bỏ qua câu này'}
            </p>
            {grade.explanation && <p className="whitespace-pre-wrap break-words">{grade.explanation}</p>}
          </div>}
          {confirming && <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <h3 ref={confirmHeading} tabIndex={-1} className="scroll-mt-28 font-semibold focus:outline-none">
              Còn {unanswered} câu chưa trả lời. Các câu này sẽ tính sai.
            </h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryButton} onClick={() => { setConfirming(false); submitButton.current?.focus(); }}>Quay lại làm bài</button>
              <button type="button" className={primaryButton} onClick={() => void submit()}>Nộp bài ngay</button>
            </div>
          </div>}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 p-3 sm:px-5">
          <button type="button" className={secondaryButton} disabled={busy || index === 0} onClick={() => goToQuestion(index - 1)}>
            <ArrowLeft size={15} aria-hidden="true" /> Câu trước
          </button>
          <button type="button" className={secondaryButton} disabled={busy || index === total - 1} onClick={() => goToQuestion(index + 1)}>
            Câu tiếp <ArrowRight size={15} aria-hidden="true" />
          </button>
          {canLearn && !result && <button ref={submitButton} type="submit" className={`${primaryButton} ml-auto`} disabled={busy || outdated} aria-busy={busy}>
            <Send size={15} aria-hidden="true" /> {busy ? 'Đang chấm…' : 'Nộp bài'}
          </button>}
        </div>
      </section>
      <aside className={progressCard} aria-labelledby={`${id}-progress`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${id}-progress`} className="flex items-center gap-2 text-sm font-semibold text-slate-950">
            <ClipboardCheck size={17} aria-hidden="true" className="text-brand-600" />{result ? 'Xem lại bài làm' : 'Tiến độ làm bài'}
          </h2>
          <span className="text-xs font-medium tabular-nums text-slate-600">{result ? `${result.correctCount}/${total} đúng` : `${answered}/${total} đã trả lời`}</span>
        </div>
        {!result && <div role="progressbar" aria-label="Tiến độ trả lời" aria-valuenow={answered} aria-valuemin={0} aria-valuemax={total}
          className="h-2 overflow-hidden rounded-full bg-brand-100">
          <div className="h-full rounded-full bg-brand-600 motion-safe:transition-[width]" style={{ width: `${answered * 100 / total}%` }} />
        </div>}
        <nav aria-label="Danh sách câu hỏi" className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-2">
          {answers.map((choices, position) => {
            const status = result ? result.questions[position].correct ? 'Đúng' : choices.length ? 'Sai' : 'Bỏ qua'
              : choices.length ? 'Đã trả lời' : 'Chưa trả lời';
            const color = status === 'Đúng' ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : status === 'Sai' ? 'border-red-200 bg-red-50 text-red-800'
                : status === 'Đã trả lời' ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-700';
            return <button key={position} type="button" aria-label={`Câu ${position + 1}, ${status.toLowerCase()}`} aria-current={position === index ? 'step' : undefined}
              title={status} disabled={busy} onClick={() => goToQuestion(position)}
              className={`min-h-10 rounded-lg border px-1 text-sm font-semibold tabular-nums hover:border-brand-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 aria-[current=step]:ring-2 aria-[current=step]:ring-brand-500 ${color}`}>
              {position + 1}
            </button>;
          })}
        </nav>
        <dl className="space-y-2 border-t border-slate-100 pt-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-slate-600"><Target size={16} aria-hidden="true" /> Điểm đạt</dt>
            <dd className="font-semibold tabular-nums">{formatScore(lesson.passingScore)}%</dd>
          </div>
          {bestScore !== undefined && <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-slate-600"><Trophy size={16} aria-hidden="true" /> Điểm cao nhất</dt>
            <dd className="font-semibold tabular-nums">{formatScore(bestScore)}%</dd>
          </div>}
        </dl>
      </aside>
    </div>
  </form>;
}
