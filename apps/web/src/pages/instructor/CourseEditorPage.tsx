import { useEffect, useRef, useState } from 'react';
import { DetailSkeleton, RowsSkeleton } from '../../components/common/Skeleton';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, GripVertical, Plus, Send, Trash2 } from 'lucide-react';
import { instructorApi, instructorError, lessonTypeLabels } from './instructor-api';
import type { Category, CourseDetail, CourseInput, LanguageOption, Lesson, LessonInput, Section } from './instructor-api';
import { CourseFields, CourseStatus, ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from './course-fields';
import { LessonEditor, newLesson } from './LessonEditor';

type EditingLesson = {
  initial: LessonInput;
  lessonId?: string;
  sectionId?: string;
  newSectionTitle?: string;
};
type Dragging = { id: string; sectionId?: string };

function OrderControls({ label, canMoveUp, canMoveDown, busy, onMove, onDrag }: {
  label: string; canMoveUp: boolean; canMoveDown: boolean; busy: boolean;
  onMove: (offset: number) => void; onDrag: () => void;
}) {
  return <div className="flex shrink-0 items-center gap-1">
    <span className="cursor-grab px-1 text-gray-500" draggable={!busy} title="Kéo để sắp xếp"
      onDragStart={(event) => {
        event.stopPropagation();
        event.dataTransfer.setData('text/plain', label);
        event.dataTransfer.effectAllowed = 'move';
        onDrag();
      }}><GripVertical size={17} aria-hidden="true" /></span>
    <button className={secondaryButton} type="button" aria-label={`Đưa ${label} lên`}
      disabled={busy || !canMoveUp} onClick={() => onMove(-1)}><ArrowUp size={15} aria-hidden="true" /></button>
    <button className={secondaryButton} type="button" aria-label={`Đưa ${label} xuống`}
      disabled={busy || !canMoveDown} onClick={() => onMove(1)}><ArrowDown size={15} aria-hidden="true" /></button>
  </div>;
}

export function CourseEditorPage() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const base = `/courses/${courseId}`;
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [draft, setDraft] = useState<CourseInput | null>(null);
  const [catalog, setCatalog] = useState<Category[]>([]);
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [sectionTitle, setSectionTitle] = useState('');
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null);
  const [lesson, setLesson] = useState<EditingLesson | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dragging = useRef<Dragging | null>(null);
  const lessonPanel = useRef<HTMLDivElement>(null);
  const locked = course?.status === 'PENDING_REVIEW' || course?.status === 'ARCHIVED';
  const metadataChanged = course && draft && (
    draft.title !== course.title || draft.description !== course.description ||
    draft.categoryId !== course.categoryId || draft.difficulty !== course.difficulty
  );
  const editingContent = Boolean(metadataChanged || rename || lesson);

  useEffect(() => {
    let active = true;
    setCourse(null);
    setLesson(null);
    setRename(null);
    setError('');
    setNotice('');
    Promise.all([instructorApi<CourseDetail>(base), instructorApi<Category[]>('/categories'), instructorApi<LanguageOption[]>('/languages')])
      .then(([detail, categories, options]) => {
        if (!active) return;
        setCourse(detail);
        setDraft(detail);
        setCatalog(categories);
        setLanguages(options);
      })
      .catch((cause: unknown) => { if (active) setError(instructorError(cause)); });
    return () => { active = false; };
  }, [base]);

  useEffect(() => {
    if (lesson) lessonPanel.current?.scrollIntoView({ block: 'start' });
  }, [lesson]);

  async function changeCourse(path: string, method: string, body?: unknown, message?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await instructorApi<CourseDetail>(path, method, body);
      setCourse(updated);
      if (message) setNotice(message);
      return updated;
    } catch (cause) {
      setError(instructorError(cause));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function addSection(event: FormEvent) {
    event.preventDefault();
    const title = sectionTitle.trim();
    if (!title) return;
    if (course?.status === 'PUBLISHED') {
      setLesson({ initial: newLesson('TEXT'), newSectionTitle: title });
      return;
    }
    if (await changeCourse(`${base}/sections`, 'POST', { title }, 'Đã thêm chương.')) setSectionTitle('');
  }

  async function openLesson(lessonId: string) {
    setBusy(true);
    setError('');
    try {
      const initial = await instructorApi<Lesson>(`${base}/lessons/${lessonId}`);
      setLesson({ initial, lessonId, sectionId: initial.sectionId });
    } catch (cause) {
      setError(instructorError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveLesson(input: LessonInput) {
    if (!lesson) return;
    if (lesson.newSectionTitle) {
      if (!await changeCourse(`${base}/sections`, 'POST', { title: lesson.newSectionTitle, firstLesson: input }, 'Đã thêm chương và mục học.')) return;
      setSectionTitle('');
    } else {
      const path = `${base}/sections/${lesson.sectionId}/lessons`;
      const saved = lesson.lessonId
        ? await changeCourse(`${path}/${lesson.lessonId}`, 'PUT', input, 'Đã lưu mục học.')
        : await changeCourse(path, 'POST', input, 'Đã thêm mục học.');
      if (!saved) return;
    }
    setLesson(null);
  }

  function reorder(items: { id: string }[], from: number, to: number, path: string) {
    if (busy || from < 0 || to < 0 || to >= items.length || from === to) return;
    const ids = items.map(({ id }) => id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    void changeCourse(path, 'PUT', { ids });
  }

  async function removeCourse() {
    if (!window.confirm('Xóa khóa học và toàn bộ mục học?')) return;
    setBusy(true);
    setError('');
    try {
      await instructorApi<void>(base, 'DELETE');
      navigate('/instructor');
    } catch (cause) {
      setError(instructorError(cause));
    } finally {
      setBusy(false);
    }
  }

  function sectionPanel(section: Section, position: number, sections: Section[]) {
    const sectionPath = `${base}/sections/${section.id}`;
    const lessonOrder = `${sectionPath}/lessons/order`;
    const sectionOrder = `${base}/sections/order`;
    return <li key={section.id} className="space-y-3 rounded-xl border border-gray-200 p-4"
      onDragOver={(event) => { if (!locked && !dragging.current?.sectionId) event.preventDefault(); }}
      onDrop={(event) => {
        const source = dragging.current;
        dragging.current = null;
        if (!source || source.sectionId || locked) return;
        event.preventDefault();
        reorder(sections, sections.findIndex(({ id }) => id === source.id), position, sectionOrder);
      }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="break-words font-semibold text-gray-900">{section.title}</h3>
        {!locked && <div className="flex flex-wrap items-center gap-2">
          <OrderControls label={section.title} canMoveUp={position > 0} canMoveDown={position < sections.length - 1}
            busy={busy} onMove={(offset) => reorder(sections, position, position + offset, sectionOrder)}
            onDrag={() => { dragging.current = { id: section.id }; }} />
          <button className={secondaryButton} disabled={busy} onClick={() => setRename({ id: section.id, title: section.title })}>Đổi tên</button>
          <button className={secondaryButton} type="button" disabled={busy} aria-label={`Xóa chương ${section.title}`}
            onClick={() => {
              if (window.confirm('Xóa chương và toàn bộ mục học trong chương?')) {
                void changeCourse(sectionPath, 'DELETE').then((removed) => {
                  if (removed && lesson?.sectionId === section.id) setLesson(null);
                });
              }
            }}><Trash2 size={15} aria-hidden="true" /></button>
        </div>}
      </div>
      {rename?.id === section.id && !locked && <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
        event.preventDefault();
        if (await changeCourse(sectionPath, 'PUT', { title: rename.title }, 'Đã đổi tên chương.')) setRename(null);
      }}>
        <label className="grow text-sm font-medium">Tên chương
          <input className={inputClass} required maxLength={160} disabled={busy} value={rename.title}
            onChange={(event) => setRename({ ...rename, title: event.target.value })} />
        </label>
        <button className={primaryButton} type="submit" disabled={busy}>Lưu</button>
        <button className={secondaryButton} type="button" disabled={busy} onClick={() => setRename(null)}>Hủy</button>
      </form>}
      {section.lessons.length === 0 && <p className="text-sm text-gray-600">Chương chưa có mục học.</p>}
      <ul className="divide-y divide-gray-100">
        {section.lessons.map((item, index) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2"
          onDragOver={(event) => { if (!locked && dragging.current?.sectionId === section.id) event.preventDefault(); }}
          onDrop={(event) => {
            const source = dragging.current;
            if (locked || source?.sectionId !== section.id) return;
            event.stopPropagation();
            event.preventDefault();
            dragging.current = null;
            reorder(section.lessons, section.lessons.findIndex(({ id }) => id === source.id), index, lessonOrder);
          }}>
          <div className="min-w-0">
            <button className="break-words text-left text-sm font-semibold text-brand-700 hover:underline disabled:opacity-50"
              disabled={busy} onClick={() => void openLesson(item.id)}>{item.title}</button>
            <p className="text-xs text-gray-600">{lessonTypeLabels[item.type]}{item.isPreview ? ' · Xem thử' : ''}</p>
          </div>
          {!locked && <div className="flex items-center gap-2">
            <OrderControls label={item.title} canMoveUp={index > 0} canMoveDown={index < section.lessons.length - 1}
              busy={busy} onMove={(offset) => reorder(section.lessons, index, index + offset, lessonOrder)}
              onDrag={() => { dragging.current = { id: item.id, sectionId: section.id }; }} />
            <button className={secondaryButton} type="button" disabled={busy} aria-label={`Xóa mục học ${item.title}`}
              onClick={() => {
                if (window.confirm('Xóa mục học này?')) {
                  void changeCourse(`${sectionPath}/lessons/${item.id}`, 'DELETE').then((removed) => {
                    if (removed && lesson?.lessonId === item.id) setLesson(null);
                  });
                }
              }}><Trash2 size={15} aria-hidden="true" /></button>
          </div>}
        </li>)}
      </ul>
      {!locked && <button className={secondaryButton} disabled={busy} onClick={() => setLesson({ initial: newLesson('TEXT'), sectionId: section.id })}>
        <Plus size={16} aria-hidden="true" /> Thêm mục học
      </button>}
    </li>;
  }

  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
    <Link to="/instructor" className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
      <ArrowLeft size={16} aria-hidden="true" /> Khóa học của tôi
    </Link>
    {error && <ErrorNotice message={error} />}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    {!course && !error && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <RowsSkeleton label="Đang tải đề cương" />
      <DetailSkeleton label="Đang tải thông tin khóa học" />
    </div>}
    {course && draft && <>
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="break-words text-3xl font-bold tracking-tight text-gray-900">{course.title}</h1>
          <CourseStatus status={course.status} />
        </div>
        {locked && <p className="mt-2 text-sm text-gray-600">Có thể xem nội dung. Chỉnh sửa bị khóa ở trạng thái hiện tại.</p>}
        {course.rejectionReason && <p className="mt-3 break-words text-sm text-red-700">Lý do từ chối · {course.rejectionReason}</p>}
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_22rem]">
        <section className={panelClass}>
          <h2 className="mb-4 text-lg font-semibold">Đề cương</h2>
          {!locked && <form onSubmit={addSection} className="mb-5 flex flex-wrap items-end gap-2">
            <label className="grow text-sm font-medium text-gray-700">Tên chương mới
              <input className={inputClass} maxLength={160} required disabled={busy} value={sectionTitle}
                onChange={(event) => setSectionTitle(event.target.value)} />
            </label>
            <button className={secondaryButton} disabled={busy} type="submit"><Plus size={16} aria-hidden="true" /> Thêm chương</button>
          </form>}
          {course.sections.length === 0 && <p className="text-sm text-gray-600">Chưa có chương nào.</p>}
          <ol className="space-y-3" onDragEnd={() => { dragging.current = null; }}>{course.sections.map(sectionPanel)}</ol>
        </section>
        <div className="space-y-5">
          <Link to={`/instructor/courses/${courseId}/assessments`} className={secondaryButton}>Bài đánh giá</Link>
          <Link to={`/instructor/courses/${courseId}/insights`} className={secondaryButton}>Thống kê khóa học</Link>
          <form className={panelClass} onSubmit={(event) => {
            event.preventDefault();
            void changeCourse(base, 'PUT', draft, 'Đã lưu thông tin khóa học.').then((updated) => {
              if (updated) setDraft(updated);
            });
          }}>
            <h2 className="mb-4 text-lg font-semibold">Thông tin khóa học</h2>
            <fieldset disabled={busy || locked}>
              <CourseFields value={draft} categories={catalog} onChange={setDraft} />
              {!locked && <button type="submit" className={`${primaryButton} mt-4`}>Lưu thông tin</button>}
            </fieldset>
          </form>
          {(course.status === 'DRAFT' || course.status === 'REJECTED') && <section className={`${panelClass} space-y-3`}>
            <h2 className="text-lg font-semibold">Gửi duyệt</h2>
            {course.reviewIssues.length > 0 ? <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
              {course.reviewIssues.map((issue, index) => <li key={index}>{issue}</li>)}
            </ul> : <p className="text-sm text-gray-600">Khóa học đủ điều kiện để gửi duyệt.</p>}
            {editingContent && <p className="text-sm text-gray-600">Lưu hoặc đóng phần đang soạn trước khi gửi duyệt.</p>}
            <button type="button" className={primaryButton} disabled={busy || editingContent || course.reviewIssues.length > 0}
              onClick={() => void changeCourse(`${base}/submit`, 'POST', undefined, 'Đã gửi khóa học để duyệt.')}>
              <Send size={16} aria-hidden="true" /> Gửi duyệt
            </button>
          </section>}
          {(course.status === 'DRAFT' || course.status === 'REJECTED') &&
            <button type="button" className="text-sm font-medium text-red-700 hover:underline disabled:opacity-50"
              disabled={busy} onClick={() => void removeCourse()}>Xóa khóa học</button>}
        </div>
      </div>
      {lesson && <div ref={lessonPanel} className="scroll-mt-20">
        {lesson.newSectionTitle && <p className="mb-3 text-sm text-gray-600">Thêm mục đầu tiên cho chương {lesson.newSectionTitle}.</p>}
        {error && <div className="mb-3"><ErrorNotice message={error} /></div>}
        <LessonEditor key={lesson.lessonId ?? lesson.sectionId ?? lesson.newSectionTitle} courseId={course.id} initial={lesson.initial}
          creating={!lesson.lessonId} readOnly={locked} busy={busy} languages={languages} onClose={() => setLesson(null)}
          onSave={(value) => void saveLesson(value)} />
      </div>}
    </>}
  </div>;
}
