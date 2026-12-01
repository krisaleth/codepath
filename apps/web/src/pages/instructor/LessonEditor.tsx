import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { EditorSkeleton, TextEditorSkeleton } from '../../components/common/Skeleton';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { TextLessonContent } from '../../components/common/TextLessonContent';
import { LessonVideo } from '../../components/common/LessonVideo';
import type { VideoAsset } from '../../components/common/LessonVideo';
import { apiErrorMessage, apiFetch } from '../../api/client';
import { codeVerdicts, editorLanguageFor, languageName } from '../../api/code';
import type { ReferenceCheckResult } from '../../api/code';
import { Plus, X } from 'lucide-react';
import type { LanguageCode, LanguageOption, LessonInput, Question, TestCase } from './instructor-api';
import { instructorApi, lessonTypeLabels } from './instructor-api';
import { inputClass, panelClass, primaryButton, secondaryButton } from './course-fields';

const TextLessonEditor = lazy(() => import('./TextLessonEditor'));
const CodeEditor = lazy(async () => ({ default: (await import('../../components/common/CodeEditorStub')).CodeEditorStub }));
const maxVideoBytes = 200 * 1024 * 1024;

function videoType(file: File) {
  if (/\.mp4$/i.test(file.name)) return 'video/mp4';
  if (/\.webm$/i.test(file.name)) return 'video/webm';
}

export function newLesson(
  type: LessonInput['type'], { title, isPreview } = { title: '', isPreview: false },
  enabled: LanguageCode['language'][] = ['python3'],
): LessonInput {
  const base = { title, isPreview };
  switch (type) {
    case 'TEXT': return { ...base, type, markdown: '' };
    case 'VIDEO': return { ...base, type };
    case 'QUIZ': return { ...base, type, passingScore: 70, questions: [] };
    case 'CODING': {
      const language = enabled.includes('python3') ? 'python3' : enabled[0];
      return {
        ...base, type, problem: '', hint: '', timeLimitMs: 2000, memoryLimitMb: 256,
        languages: language ? [{ language, starterCode: '', referenceSolution: '' }] : [],
        testCases: [],
      };
    }
  }
}

function TextArea({ label, value, onChange, required, mono }: {
  label: string; value: string; onChange: (value: string) => void; required?: boolean; mono?: boolean;
}) {
  return <label className="block text-sm font-medium text-gray-700">
    {label}
    <textarea required={required} rows={mono ? 5 : 4} className={`${inputClass} ${mono ? 'font-mono' : ''}`}
      value={value} onChange={(event) => onChange(event.target.value)} />
  </label>;
}

function QuizFields({ lesson, onChange }: {
  lesson: Extract<LessonInput, { type: 'QUIZ' }>;
  onChange: (value: LessonInput) => void;
}) {
  const { questions } = lesson;
  function updateQuestion(index: number, patch: Partial<Question>) {
    onChange({ ...lesson, questions: questions.map((question, position) => position === index ? { ...question, ...patch } : question) });
  }
  function addQuestion() {
    const choices = [{ text: '', isCorrect: false }, { text: '', isCorrect: false }];
    onChange({ ...lesson, questions: [...questions, { prompt: '', mode: 'SINGLE', choices, explanation: '' }] });
  }

  return <div className="space-y-4">
    <label className="block max-w-48 text-sm font-medium text-gray-700">
      Điểm đạt (%)
      <input type="number" required min={0} max={100} step="any" className={inputClass} value={lesson.passingScore}
        onChange={(event) => onChange({ ...lesson, passingScore: event.target.valueAsNumber })} />
    </label>
    {questions.map((question, index) => <fieldset key={index} className="space-y-3 rounded-xl border border-gray-200 px-4 pb-4">
      <legend className="px-2 text-sm font-semibold">Câu hỏi {index + 1}</legend>
      <TextArea label="Nội dung câu hỏi" required value={question.prompt} onChange={(prompt) => updateQuestion(index, { prompt })} />
      <label className="block text-sm font-medium text-gray-700">
        Loại câu hỏi
        <select className={inputClass} value={question.mode} onChange={(event) => {
          const mode = event.target.value as Question['mode'];
          const firstCorrect = question.choices.findIndex((choice) => choice.isCorrect);
          const choices = mode === 'MULTIPLE' ? question.choices : question.choices.map((choice, position) => ({ ...choice, isCorrect: position === firstCorrect }));
          updateQuestion(index, { mode, choices });
        }}>
          <option value="SINGLE">Một đáp án đúng</option>
          <option value="MULTIPLE">Nhiều đáp án đúng</option>
        </select>
      </label>
      <div className="space-y-2">
        {question.choices.map((choice, position) => <div className="flex items-center gap-2" key={position}>
          <input type={question.mode === 'SINGLE' ? 'radio' : 'checkbox'} name={`correct-choice-${index}`}
            aria-label={`Đánh dấu đáp án ${position + 1} đúng`} checked={choice.isCorrect}
            onChange={(event) => {
              const isCorrect = event.target.checked;
              const choices = question.choices.map((item, itemIndex) => ({
                ...item,
                isCorrect: itemIndex === position ? isCorrect : question.mode === 'SINGLE' ? false : item.isCorrect,
              }));
              updateQuestion(index, { choices });
            }} />
          <input required aria-label={`Đáp án ${position + 1}`} placeholder={`Đáp án ${position + 1}`}
            className={inputClass} value={choice.text} onChange={(event) => updateQuestion(index, {
              choices: question.choices.map((item, itemIndex) => itemIndex === position ? { ...item, text: event.target.value } : item),
            })} />
          {question.choices.length > 2 && <button type="button" className={secondaryButton} aria-label={`Xóa đáp án ${position + 1}`}
            onClick={() => updateQuestion(index, { choices: question.choices.filter((_, choiceIndex) => choiceIndex !== position) })}>
            <X size={15} aria-hidden="true" />
          </button>}
        </div>)}
      </div>
      <button type="button" className={secondaryButton}
        onClick={() => updateQuestion(index, { choices: [...question.choices, { text: '', isCorrect: false }] })}>Thêm đáp án</button>
      <TextArea label="Giải thích" value={question.explanation} onChange={(explanation) => updateQuestion(index, { explanation })} />
      <button type="button" className="text-sm font-medium text-red-700 hover:underline"
        onClick={() => onChange({ ...lesson, questions: questions.filter((_, questionIndex) => questionIndex !== index) })}>Xóa câu hỏi</button>
    </fieldset>)}
    <button type="button" className={secondaryButton} onClick={addQuestion}><Plus size={16} aria-hidden="true" /> Thêm câu hỏi</button>
  </div>;
}

function CodingFields({ courseId, lesson, languages, readOnly, onChange, onChecking }: {
  courseId: string;
  lesson: Extract<LessonInput, { type: 'CODING' }>;
  languages: LanguageOption[];
  readOnly: boolean;
  onChange: Dispatch<SetStateAction<LessonInput>>;
  onChecking: (checking: boolean) => void;
}) {
  const [check, setCheck] = useState<{ key: string; result?: ReferenceCheckResult; error?: string }>();
  const [checking, setChecking] = useState(false);
  const ready = lesson.languages.length > 0 && lesson.languages.every(({ referenceSolution }) => referenceSolution.trim()) &&
    lesson.testCases.some(({ isHidden }) => isHidden);
  const key = JSON.stringify([lesson.timeLimitMs, lesson.memoryLimitMb,
    lesson.languages.map(({ language, referenceSolution }) => [language, referenceSolution]), lesson.testCases]);
  const visible = check?.key === key ? check : undefined;
  const languageOptions = new Map(languages.map((option) => [option.id, option]));

  async function verifyReference() {
    setCheck(undefined);
    setChecking(true);
    onChecking(true);
    try {
      const result = await instructorApi<ReferenceCheckResult>(`/courses/${courseId}/reference-check`, 'POST', lesson);
      setCheck({ key, result });
    } catch (error) {
      setCheck({ key, error: apiErrorMessage(error) });
    } finally {
      setChecking(false);
      onChecking(false);
    }
  }

  function updateLanguage(language: LanguageCode['language'], field: 'starterCode' | 'referenceSolution', value: string | undefined) {
    onChange((current) => current.type === 'CODING' ? {
      ...current,
      languages: current.languages.map((entry) => entry.language === language ? { ...entry, [field]: value ?? '' } : entry),
    } : current);
  }
  function updateTest(index: number, patch: Partial<TestCase>) {
    onChange({ ...lesson, testCases: lesson.testCases.map((test, position) => position === index ? { ...test, ...patch } : test) });
  }

  return <div className="space-y-4">
    <TextArea label="Đề bài (Markdown)" required value={lesson.problem} onChange={(problem) => onChange({ ...lesson, problem })} />
    <TextArea label="Gợi ý" value={lesson.hint} onChange={(hint) => onChange({ ...lesson, hint })} />
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm font-medium text-gray-700">
        Thời gian tối đa (ms)
        <input type="number" min={1} max={10000} required className={inputClass} value={lesson.timeLimitMs}
          onChange={(event) => onChange({ ...lesson, timeLimitMs: event.target.valueAsNumber })} />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Bộ nhớ tối đa (MB)
        <input type="number" min={16} max={512} required className={inputClass} value={lesson.memoryLimitMb}
          onChange={(event) => onChange({ ...lesson, memoryLimitMb: event.target.valueAsNumber })} />
      </label>
    </div>
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-semibold">Ngôn ngữ và lời giải</legend>
      <div className="flex flex-wrap gap-4">
        {languages.map(({ id: language, name, enabled }) => {
          const selected = lesson.languages.some((item) => item.language === language);
          return <label className="flex items-center gap-2 text-sm" key={language}>
            <input type="checkbox" checked={selected} disabled={!enabled && !selected} onChange={(event) => onChange({
              ...lesson,
              languages: event.target.checked
                ? [...lesson.languages, { language, starterCode: '', referenceSolution: '' }]
                : lesson.languages.filter((item) => item.language !== language),
            })} /> {name}{!enabled ? ' (đã tắt)' : ''}
          </label>;
        })}
      </div>
      {lesson.languages.map((entry) => <div key={entry.language} className="space-y-4 rounded-xl border border-gray-200 p-4">
        <h3 className="text-sm font-semibold">{languageName(entry.language, languageOptions.get(entry.language)?.name)}</h3>
        {(['starterCode', 'referenceSolution'] as const).map((field) => {
          const label = field === 'starterCode' ? 'Mã khởi tạo' : 'Lời giải tham chiếu';
          return <div key={field} className="space-y-2">
            <p className="text-sm font-medium text-gray-700">{label}</p>
            <Suspense fallback={<EditorSkeleton height={240} />}>
              <CodeEditor value={entry[field]} language={editorLanguageFor(entry.language, languageOptions.get(entry.language)?.editorLanguage)} height={240} readOnly={readOnly}
                ariaLabel={`${label} · ${languageName(entry.language, languageOptions.get(entry.language)?.name)}`}
                onChange={(value) => updateLanguage(entry.language, field, value)} />
            </Suspense>
          </div>;
        })}
      </div>)}
    </fieldset>
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">Test case</h3>
      {lesson.testCases.map((test, index) => <fieldset key={index} className="space-y-3 rounded-xl border border-gray-200 px-4 pb-4">
        <legend className="px-2 text-sm font-semibold">Test case {index + 1}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextArea label="Đầu vào" mono value={test.input} onChange={(input) => updateTest(index, { input })} />
          <TextArea label="Đầu ra mong đợi" mono value={test.expectedOutput} onChange={(expectedOutput) => updateTest(index, { expectedOutput })} />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <label className="block max-w-32 text-sm font-medium text-gray-700">
            Trọng số
            <input type="number" required step="any" min={0} className={inputClass} value={test.weight}
              onChange={(event) => updateTest(index, { weight: event.target.valueAsNumber })} />
          </label>
          <label className="flex items-center gap-2 pb-2.5 text-sm">
            <input type="checkbox" checked={test.isHidden} onChange={(event) => updateTest(index, { isHidden: event.target.checked })} /> Test ẩn
          </label>
        </div>
        <button type="button" className="text-sm font-medium text-red-700 hover:underline" onClick={() => onChange({
          ...lesson, testCases: lesson.testCases.filter((_, position) => position !== index),
        })}>Xóa test case</button>
      </fieldset>)}
      <button type="button" className={secondaryButton} onClick={() => onChange({
        ...lesson, testCases: [...lesson.testCases, { input: '', expectedOutput: '', weight: 1, isHidden: false }],
      })}><Plus size={16} aria-hidden="true" /> Thêm test case</button>
    </div>
    <div className="space-y-2 rounded-xl border border-gray-200 p-4">
      <p className="text-sm text-gray-600">Nhập lời giải cho từng ngôn ngữ và thêm ít nhất một test case ẩn.</p>
      <button type="button" className={secondaryButton} disabled={!ready || readOnly}
        onClick={() => void verifyReference()}>{checking ? 'Đang kiểm tra…' : 'Kiểm tra lời giải'}</button>
      {visible?.error && <p role="alert" className="whitespace-pre-line text-sm text-red-700">{visible.error}</p>}
      {visible?.result && <p role="status" className={visible.result.passed ? 'text-sm text-emerald-800' : 'text-sm text-red-700'}>
        {visible.result.passed ? `Đạt ${visible.result.total}/${visible.result.total} test case. Lưu mục học để áp dụng kết quả.`
          : `${visible.result.failure.language ? `${languageName(visible.result.failure.language, languageOptions.get(visible.result.failure.language)?.name)} · ` : ''}Test case ${visible.result.failure.testNumber} · ${codeVerdicts[visible.result.failure.resultType]}.`}
      </p>}
    </div>
  </div>;
}

export function LessonPreview({ lesson, courseId, languages }: { lesson: LessonInput; courseId: string; languages?: LanguageOption[] }) {
  if (lesson.type === 'VIDEO') return <LessonVideo courseId={courseId} {...lesson} />;
  if (lesson.type === 'QUIZ') {
    return <div className="space-y-4">
      <p className="text-sm text-gray-600">Điểm đạt {lesson.passingScore}%</p>
      <ol className="list-decimal space-y-4 pl-5">
        {lesson.questions.map((question, index) => <li key={index} className="space-y-2">
          <p className="whitespace-pre-wrap font-medium">{question.prompt}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">{question.choices.map((choice, position) => <li key={position}>{choice.text}</li>)}</ul>
        </li>)}
      </ol>
    </div>;
  }
  if (lesson.type === 'TEXT') return <TextLessonContent html={lesson.html} markdown={lesson.markdown} />;
  return <div className="space-y-4">
    <p className="text-sm text-gray-600">{lesson.languages.map(({ language, name }) => languageName(language, name ?? languages?.find(({ id }) => id === language)?.name)).join(', ')}</p>
    <MarkdownContent value={lesson.problem} />
  </div>;
}

export function LessonEditor({ courseId, initial, creating, readOnly, busy, languages, onClose, onSave }: {
  courseId: string; initial: LessonInput; creating: boolean; readOnly: boolean; busy: boolean;
  languages: LanguageOption[];
  onClose: () => void; onSave: (input: LessonInput) => void;
}) {
  const [lesson, setLesson] = useState(initial);
  const [preview, setPreview] = useState(readOnly);
  const [importing, setImporting] = useState(false);
  const [checkingReference, setCheckingReference] = useState(false);
  const [videoFile, setVideoFile] = useState<File>();
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [videoError, setVideoError] = useState('');
  const [uploading, setUploading] = useState(false);
  const upload = useRef<AbortController | null>(null);
  const blocked = busy || importing || uploading || checkingReference;

  useEffect(() => {
    if (!videoFile) { setPreviewUrl(undefined); return; }
    const url = URL.createObjectURL(videoFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);
  useEffect(() => () => upload.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (readOnly || preview || blocked) return;
    if (lesson.type !== 'VIDEO') {
      onSave(lesson);
      return;
    }
    const { type: lessonType, title, isPreview, videoAsset } = lesson;
    if (!videoFile) {
      if (videoAsset) onSave({ type: lessonType, title, isPreview, videoAsset });
      return;
    }

    const type = videoType(videoFile);
    if (!type) return;
    setVideoError('');
    setUploading(true);
    const controller = new AbortController();
    upload.current = controller;
    try {
      const { data } = await apiFetch<{ data: VideoAsset }>(`/instructor/courses/${courseId}/lesson-videos`, {
        method: 'POST', body: videoFile, signal: controller.signal, headers: {
          'Content-Type': type, 'X-Video-Name': encodeURIComponent(videoFile.name.slice(0, 200).replace(/[\uD800-\uDBFF]$/, '')),
        },
      });
      const saved = { type: lessonType, title, isPreview, videoAsset: data };
      setLesson(saved);
      setVideoFile(undefined);
      onSave(saved);
    } catch (error) {
      if (!controller.signal.aborted) setVideoError(apiErrorMessage(error));
    } finally {
      upload.current = null;
      setUploading(false);
    }
  }

  return <section className={panelClass} aria-label="Mục học">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{creating ? 'Thêm mục học' : initial.title}</h2>
      <button className={secondaryButton} type="button" disabled={blocked} onClick={onClose}><X size={15} aria-hidden="true" /> Đóng</button>
    </div>
    {!readOnly && <div className="mb-4 flex gap-2">
      <button type="button" className={preview ? secondaryButton : primaryButton} disabled={blocked} aria-pressed={!preview} onClick={() => setPreview(false)}>Chỉnh sửa</button>
      <button type="button" className={preview ? primaryButton : secondaryButton} disabled={blocked} aria-pressed={preview} onClick={() => setPreview(true)}>Xem trước</button>
    </div>}
    {readOnly || preview ? (lesson.type === 'VIDEO' && previewUrl
      ? <video src={previewUrl} aria-label="Xem thử tệp video" className="max-h-[32rem] w-full rounded-lg bg-black" controls playsInline preload="metadata" />
      : <LessonPreview lesson={lesson} courseId={courseId} languages={languages} />) : <form onSubmit={submit}>
      {uploading && <div className="mb-3 space-y-1 text-sm text-gray-600">
        <p role="status">Đang gửi video và lưu mục học…</p>
        <progress aria-label="Tiến trình gửi video" className="block h-1.5 w-full accent-brand-600" />
      </div>}
      {videoError && lesson.type === 'VIDEO' && <p role="alert" className="mb-3 text-sm text-red-700">{videoError}</p>}
      <fieldset className="space-y-4" disabled={blocked}>
        <label className="block text-sm font-medium text-gray-700">
          Tiêu đề mục học
          <input required maxLength={160} className={inputClass} value={lesson.title} onChange={(event) => setLesson({ ...lesson, title: event.target.value })} />
        </label>
        {creating && <label className="block text-sm font-medium text-gray-700">
          Loại mục học
          <select className={inputClass} value={lesson.type} onChange={(event) => {
            setLesson(newLesson(event.target.value as LessonInput['type'], lesson, languages.filter(({ enabled }) => enabled).map(({ id }) => id)));
            setVideoFile(undefined);
            setVideoError('');
          }}>
            {Object.entries(lessonTypeLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
          </select>
        </label>}
        {lesson.type === 'QUIZ' && <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <input type="checkbox" disabled={!creating} checked={Boolean(lesson.assessmentOnly)} onChange={(event) => {
            const assessmentOnly = event.target.checked;
            setLesson({ ...lesson, assessmentOnly, isPreview: assessmentOnly ? false : lesson.isPreview });
          }} />
          Chỉ dùng trong bài đánh giá
        </label>}
        {!(lesson.type === 'QUIZ' && lesson.assessmentOnly) && <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <input type="checkbox" checked={lesson.isPreview} onChange={(event) => setLesson({ ...lesson, isPreview: event.target.checked })} /> Cho phép xem thử
        </label>}
        {lesson.type === 'TEXT' && <Suspense fallback={<TextEditorSkeleton />}>
          <TextLessonEditor courseId={courseId} html={lesson.html} markdown={lesson.markdown} onWorkingChange={setImporting}
            onChange={(html) => setLesson((current) => current.type === 'TEXT' ? { ...current, html, markdown: '' } : current)} />
        </Suspense>}
        {lesson.type === 'VIDEO' && <div>
          <label className="block text-sm font-medium text-gray-700">Tệp video
            <input type="file" accept="video/mp4,video/webm,.mp4,.webm" required={!videoFile && !lesson.videoAsset}
              className={inputClass} onChange={(event) => {
                const selected = event.currentTarget.files?.[0];
                if (selected && (!videoType(selected) || !selected.size || selected.size > maxVideoBytes)) {
                  event.currentTarget.value = '';
                  setVideoFile(undefined);
                  setVideoError('Chọn tệp MP4 hoặc WebM có kích thước tối đa 200 MiB.');
                  return;
                }
                setVideoFile(selected);
                setVideoError('');
              }} />
          </label>
          <p className="mt-1 break-words text-xs text-gray-600">{videoFile?.name ?? lesson.videoAsset?.name ?? 'MP4 hoặc WebM · tối đa 200 MiB'}</p>
        </div>}
        {lesson.type === 'QUIZ' && <QuizFields lesson={lesson} onChange={setLesson} />}
        {lesson.type === 'CODING' && <CodingFields courseId={courseId} lesson={lesson} languages={languages}
          readOnly={blocked} onChange={setLesson} onChecking={setCheckingReference} />}
        <button className={primaryButton} type="submit">{busy ? 'Đang lưu…' : 'Lưu mục học'}</button>
      </fieldset>
    </form>}
  </section>;
}
