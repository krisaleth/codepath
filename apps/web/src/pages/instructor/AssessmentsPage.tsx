import { useEffect, useState } from 'react';
import { DetailSkeleton, RowsSkeleton } from '../../components/common/Skeleton';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, X } from 'lucide-react';
import { instructorApi, instructorError } from './instructor-api';
import type { CourseDetail } from './instructor-api';
import { ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from './course-fields';

type Source = {
  lessonId: string; lessonTitle: string; questionIndex?: number; title: string; kind: 'QUIZ' | 'CODING';
};
type AvailableItem = Source & { fingerprint: string };
type SelectedItem = (AvailableItem | (Source & { id: string })) & { points: number };
type AssessmentSummary = { id: string; title: string; opensAt: string; closesAt: string };
type AssessmentForm = Omit<AssessmentSummary, 'id'> & {
  id?: string; locked?: boolean; description: string; durationMinutes: number; attemptLimit: number;
  totalScore: number; passingScore: number; shuffleQuestions: boolean; shuffleChoices: boolean;
  answerVisibility: 'AFTER_ATTEMPTS' | 'AFTER_GRADED'; items: SelectedItem[];
};

function forLocalInput(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function newAssessment(): AssessmentForm {
  return {
    title: '', description: '', opensAt: new Date().toISOString(), closesAt: new Date(Date.now() + 86_400_000).toISOString(),
    durationMinutes: 30, attemptLimit: 1, totalScore: 10, passingScore: 7, shuffleQuestions: false, shuffleChoices: false,
    answerVisibility: 'AFTER_ATTEMPTS', items: [],
  };
}

function sourceKey(item: Source) {
  return `${item.lessonId}/${item.questionIndex ?? 'coding'}`;
}

export function AssessmentsPage() {
  const { courseId } = useParams();
  const coursePath = `/courses/${courseId}`;
  const path = `${coursePath}/assessments`;
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [list, setList] = useState<AssessmentSummary[]>([]);
  const [sources, setSources] = useState<AvailableItem[]>([]);
  const [form, setForm] = useState<AssessmentForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const courseLocked = course?.status === 'PENDING_REVIEW' || course?.status === 'ARCHIVED';
  const formLocked = Boolean(form?.locked);

  useEffect(() => {
    let active = true;
    setCourse(null);
    setForm(null);
    setError('');
    setNotice('');
    Promise.all([
      instructorApi<CourseDetail>(coursePath),
      instructorApi<AssessmentSummary[]>(path),
      instructorApi<AvailableItem[]>(`${path}/sources`),
    ]).then(([detail, assessments, available]) => {
      if (!active) return;
      setCourse(detail);
      setList(assessments);
      setSources(available);
    }).catch((cause: unknown) => { if (active) setError(instructorError(cause)); });
    return () => { active = false; };
  }, [coursePath, path]);

  async function openAssessment(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setForm(await instructorApi<AssessmentForm>(`${path}/${id}`));
    } catch (cause) {
      setError(instructorError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveAssessment(event: FormEvent) {
    event.preventDefault();
    if (!form || courseLocked) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = formLocked
        ? await instructorApi<AssessmentForm & { id: string }>(`${path}/${form.id}/closing-date`, 'PATCH', { closesAt: form.closesAt })
        : await instructorApi<AssessmentForm & { id: string }>(form.id ? `${path}/${form.id}` : path, form.id ? 'PUT' : 'POST', form);
      setList((current) => [...current.filter((assessment) => assessment.id !== saved.id), saved]);
      setForm(saved);
      setNotice(formLocked ? 'Đã gia hạn bài đánh giá.' : 'Đã lưu bài đánh giá.');
    } catch (cause) {
      setError(instructorError(cause));
    } finally {
      setBusy(false);
    }
  }

  const remainingSources = form ? sources.filter((source) => !form.items.some((item) => sourceKey(item) === sourceKey(source))) : [];

  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
    <Link to={`/instructor/courses/${courseId}`} className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
      <ArrowLeft size={16} aria-hidden="true" /> Về khóa học
    </Link>
    {error && <ErrorNotice message={error} />}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    {!course && !error && <div className="grid items-start gap-5 lg:grid-cols-[19rem_1fr]">
      <RowsSkeleton label="Đang tải danh sách bài đánh giá" />
      <DetailSkeleton label="Đang tải thông tin bài đánh giá" />
    </div>}
    {course && <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Bài đánh giá</h1>
          <p className="mt-1.5 text-sm text-gray-600">{course.title}</p>
        </div>
        {!courseLocked && <button className={primaryButton} disabled={busy || sources.length === 0} onClick={() => {
          setForm(newAssessment());
          setError('');
          setNotice('');
        }}><Plus size={17} aria-hidden="true" /> Tạo bài đánh giá</button>}
      </header>
      {courseLocked && <p className="text-sm text-gray-600">Trạng thái khóa học hiện tại chỉ cho phép xem bài đánh giá.</p>}
      {!courseLocked && !sources.length && <p className="text-sm text-gray-600">Trong đề cương, tạo mục trắc nghiệm và chọn “Chỉ dùng trong bài đánh giá”, hoặc thêm bài code đã kiểm tra lời giải.</p>}
      <div className="grid items-start gap-5 lg:grid-cols-[19rem_1fr]">
        <section className={panelClass}>
          <h2 className="mb-3 font-semibold">Danh sách bài đánh giá</h2>
          {!list.length && <p className="text-sm text-gray-600">Chưa có bài đánh giá nào.</p>}
          <ul className="space-y-2">
            {list.map((item) => <li key={item.id}>
              <button type="button" disabled={busy} className={`${secondaryButton} w-full justify-start text-left break-words`}
                onClick={() => void openAssessment(item.id)}>{item.title}</button>
            </li>)}
          </ul>
        </section>
        {form && <form className={`${panelClass} space-y-4`} onSubmit={saveAssessment}>
          <h2 className="text-lg font-semibold">{form.id ? 'Thông tin bài đánh giá' : 'Bài đánh giá mới'}</h2>
          {formLocked && !courseLocked && <p className="text-sm text-gray-600">Bài đánh giá đã có lần làm. Bạn có thể gia hạn ngày đóng.</p>}
          <fieldset disabled={busy || courseLocked || formLocked} className="space-y-4">
            <label className="block text-sm font-medium">Tiêu đề
              <input className={inputClass} required maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
            </label>
            <label className="block text-sm font-medium">Mô tả
              <textarea className={inputClass} rows={3} maxLength={10000} value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['durationMinutes', 'Thời lượng (phút)', 1, 1],
                ['attemptLimit', 'Số lần làm tối đa', 1, 1],
                ['totalScore', 'Thang điểm', 0, 'any'],
                ['passingScore', 'Điểm đạt', 0, 'any'],
              ] as const).map(([key, label, min, step]) => <label key={key} className="block text-sm font-medium">
                {label}
                <input type="number" required className={inputClass} min={min} step={step} value={form[key]}
                  onChange={(event) => setForm({ ...form, [key]: Number(event.target.value) })} />
              </label>)}
            </div>
            <label className="block text-sm font-medium">Ngày mở
              <input type="datetime-local" required className={inputClass} value={forLocalInput(form.opensAt)}
                onChange={(event) => { if (event.target.value) setForm({ ...form, opensAt: new Date(event.target.value).toISOString() }); }} />
            </label>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.shuffleQuestions} onChange={(event) => setForm({ ...form, shuffleQuestions: event.target.checked })} /> Xáo trộn câu hỏi
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.shuffleChoices} onChange={(event) => setForm({ ...form, shuffleChoices: event.target.checked })} /> Xáo trộn đáp án
              </label>
            </div>
            <label className="block text-sm font-medium">Hiển thị đáp án
              <select className={inputClass} value={form.answerVisibility}
                onChange={(event) => setForm({ ...form, answerVisibility: event.target.value as AssessmentForm['answerVisibility'] })}>
                <option value="AFTER_ATTEMPTS">Sau khi hết lượt làm</option>
                <option value="AFTER_GRADED">Sau khi chấm xong</option>
              </select>
            </label>
            <div className="space-y-3">
              <h3 className="font-semibold">Nội dung đã chọn</h3>
              {!form.items.length && <p className="text-sm text-gray-600">Chọn ít nhất một câu hỏi hoặc bài tập.</p>}
              {form.items.map((item) => <div key={sourceKey(item)} className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-3">
                <div className="min-w-0 grow">
                  <p className="break-words text-sm font-medium">{item.title}</p>
                  <p className="text-xs text-gray-600">{item.lessonTitle}</p>
                </div>
                <label className="w-24 text-xs font-medium">Điểm
                  <input type="number" required min={0} step="any" className={inputClass} value={item.points}
                    onChange={(event) => setForm({ ...form, items: form.items.map((entry) => entry === item ? { ...entry, points: Number(event.target.value) } : entry) })} />
                </label>
                <button type="button" className={secondaryButton} aria-label={`Bỏ chọn ${item.title}`} onClick={() => setForm({
                  ...form, items: form.items.filter((entry) => entry !== item),
                })}><X size={15} aria-hidden="true" /></button>
              </div>)}
              {!courseLocked && !formLocked && remainingSources.length > 0 && <label className="block text-sm font-medium">
                Sao chép từ mục học
                <select value="" className={inputClass} onChange={(event) => {
                  const selected = remainingSources.find((source) => sourceKey(source) === event.target.value);
                  if (selected) setForm({ ...form, items: [...form.items, { ...selected, points: 1 }] });
                }}>
                  <option value="">Chọn câu hỏi hoặc bài tập</option>
                  {remainingSources.map((source) => <option key={sourceKey(source)} value={sourceKey(source)}>
                    {source.lessonTitle} · {source.title}
                  </option>)}
                </select>
              </label>}
              {!courseLocked && !formLocked && form.items.some((item) => item.kind === 'QUIZ') &&
                <p className="text-xs text-gray-600">Người học có thể đã thấy đáp án khi luyện tập ở mục trắc nghiệm gốc.</p>}
            </div>
          </fieldset>
          <label className="block text-sm font-medium">Ngày đóng
            <input type="datetime-local" required disabled={busy || courseLocked} className={inputClass} value={forLocalInput(form.closesAt)}
              onChange={(event) => { if (event.target.value) setForm({ ...form, closesAt: new Date(event.target.value).toISOString() }); }} />
          </label>
          {!courseLocked && <button type="submit" className={primaryButton} disabled={busy || !form.items.length}>
            {busy ? 'Đang lưu…' : formLocked ? 'Gia hạn ngày đóng' : 'Lưu bài đánh giá'}
          </button>}
        </form>}
      </div>
    </>}
  </div>;
}
