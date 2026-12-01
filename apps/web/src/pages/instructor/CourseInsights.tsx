import { useState } from 'react';
import { DetailSkeleton, RowsSkeleton } from '../../components/common/Skeleton';
import { Link, useParams } from 'react-router-dom';
import { apiErrorMessage } from '../../api/client';
import { codeVerdicts } from '../../api/code';
import { formatScore, useLearningData } from '../learning/learning-api';
import { ErrorNotice, panelClass, secondaryButton } from './course-fields';
import { instructorApi } from './instructor-api';
import { languageName } from '../../api/code';
import type { LanguageCode } from './instructor-api';

type Insights = { title: string; learners: number; averageProgress: number | null;
  coding: { id: string; title: string; total: number; passed: number }[];
  assessments: { id: string; title: string; average: number | null; totalScore: number }[];
  hardestQuestions: { label: string; wrong: number; answered: number }[] };
type Page<T> = { items: T[]; next: string | null };
type Learner = { id: string; name: string; progress: { percent: number; solvedExercises: number } };
type Submission = { id: string; userName: string | null; lessonTitle: string | null; language?: LanguageCode['language']; name?: string; createdAt: string | null;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED'; verdict: keyof typeof codeVerdicts | 'ACCEPTED' | 'PARTIAL' | 'INTERNAL_ERROR' | null;
  score: number | null; maxScore: number | null; assessment: boolean; canRejudge: boolean };
const labels = { ...codeVerdicts, ACCEPTED: 'Đạt', PARTIAL: 'Đúng một phần', INTERNAL_ERROR: 'Lỗi hệ thống' };

function Pagination({ cursors, setCursors, next }: { cursors: string[]; setCursors: (value: string[]) => void; next?: string | null }) {
  if (!cursors.length && !next) return null;
  return <div className="flex items-center gap-2">
    <button className={secondaryButton} disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>Trang trước</button>
    <button className={secondaryButton} disabled={!next} onClick={() => next && setCursors([...cursors, next])}>Trang sau</button>
  </div>;
}

export function CourseInsights() {
  const { courseId = '' } = useParams();
  const base = `/courses/${courseId}`;
  const [learnersCursors, setLearnersCursors] = useState<string[]>([]);
  const [submissionCursors, setSubmissionCursors] = useState<string[]>([]);
  const [rejudging, setRejudging] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const insights = useLearningData<Insights>(`/instructor${base}/insights`);
  const learners = useLearningData<Page<Learner>>(`/instructor${base}/learners?after=${encodeURIComponent(learnersCursors.at(-1) ?? '')}`.replace(/\?after=$/, ''));
  const submissions = useLearningData<Page<Submission>>(`/instructor${base}/submissions?after=${encodeURIComponent(submissionCursors.at(-1) ?? '')}`.replace(/\?after=$/, ''));

  async function retry(id: string) {
    setRejudging(id);
    setError('');
    setNotice('');
    try {
      await instructorApi(`${base}/submissions/${encodeURIComponent(id)}/rejudge`, 'POST');
      setNotice('Đã đưa bài nộp vào hàng đợi chấm lại.');
      submissions.refresh();
      insights.refresh();
    } catch (cause) { setError(apiErrorMessage(cause)); }
    finally { setRejudging(undefined); }
  }

  const summary = insights.data;
  return <section className="mx-auto max-w-6xl space-y-4 px-4 py-8">
    <Link to={`/instructor${base}`} className={secondaryButton}>Về khóa học</Link>
    <h1 className="text-3xl font-bold">Thống kê khóa học</h1>
    {(insights.error || learners.error || submissions.error || error) && <ErrorNotice message={insights.error || learners.error || submissions.error || error} />}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {!summary && !insights.error && <DetailSkeleton label="Đang tải thống kê khóa học" />}
    {summary && <div className={`${panelClass} space-y-4 text-sm`}>
      <h2 className="text-lg font-semibold">{summary.title}</h2>
      <p>{summary.learners} học viên · Tiến độ trung bình {summary.averageProgress === null ? '—' : `${formatScore(summary.averageProgress)}%`}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><h3 className="font-semibold">Tỉ lệ đạt theo bài code</h3>
          <ul>{summary.coding.map((row) => <li key={row.id}>{row.title} · {row.total ? `${formatScore(row.passed / row.total * 100)}% (${row.passed}/${row.total})` : 'Chưa có bài chấm'}</li>)}</ul>
        </div>
        <div><h3 className="font-semibold">Điểm trung bình bài đánh giá</h3>
          <ul>{summary.assessments.map((row) => <li key={row.id}>{row.title} · {row.average === null ? 'Chưa có điểm' : `${formatScore(row.average)}/${formatScore(row.totalScore)}`}</li>)}</ul>
        </div>
      </div>
      {summary.hardestQuestions.length > 0 && <div><h3 className="font-semibold">Câu hỏi có nhiều lượt sai</h3>
        <ul>{summary.hardestQuestions.map((row, index) => <li key={index}>{row.label} · Sai {row.wrong}/{row.answered}</li>)}</ul>
      </div>}
    </div>}
    <div className={`${panelClass} space-y-3 text-sm`}>
      <h2 className="text-lg font-semibold">Học viên đã đăng ký</h2>
      {!learners.data && !learners.error && <RowsSkeleton label="Đang tải học viên" count={2} />}
      {learners.data?.items.length === 0 && <p>Chưa có học viên.</p>}
      <ul className="divide-y">{learners.data?.items.map((row) => <li key={row.id} className="py-2">
        {row.name} · {row.progress.percent}% · {row.progress.solvedExercises} bài code đã giải
      </li>)}</ul>
      <Pagination cursors={learnersCursors} setCursors={setLearnersCursors} next={learners.data?.next} />
    </div>
    <div className={`${panelClass} space-y-3 text-sm`}>
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="text-lg font-semibold">Bài nộp</h2>
        <button type="button" className={secondaryButton} onClick={() => { insights.refresh(); submissions.refresh(); learners.refresh(); }}>Tải lại</button>
      </div>
      {!submissions.data && !submissions.error && <RowsSkeleton label="Đang tải bài nộp" count={2} />}
      {submissions.data?.items.length === 0 && <p>Chưa có bài nộp.</p>}
      <ul className="divide-y">{submissions.data?.items.map((row) => <li key={row.id} className="space-y-1 py-2">
        <p className="break-words font-medium">{row.lessonTitle || (row.assessment ? 'Câu lập trình' : 'Bài học không xác định')} · {row.language ? languageName(row.language, row.name) : 'Code'}
          {row.assessment && ' · Bài đánh giá'}</p>
        <p className="break-words text-gray-600">{row.userName || 'Học viên không xác định'} · {row.verdict ? labels[row.verdict] : row.status === 'QUEUED' ? 'Đang chờ chấm' : 'Đang chấm'}
          {row.score !== null && row.maxScore !== null && ` · ${formatScore(row.score)}/${formatScore(row.maxScore)}`}
          {row.createdAt && <> · <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString('vi-VN')}</time></>}</p>
        {row.canRejudge && <button className={secondaryButton} disabled={Boolean(rejudging)} onClick={() => void retry(row.id)}>Chấm lại</button>}
      </li>)}</ul>
      <Pagination cursors={submissionCursors} setCursors={setSubmissionCursors} next={submissions.data?.next} />
    </div>
  </section>;
}
