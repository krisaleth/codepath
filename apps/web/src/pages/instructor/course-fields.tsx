import { BookOpen, Clock3, FileText, AlertCircle, LockKeyhole } from 'lucide-react';
import type { Category, CourseInput, CourseSummary } from './instructor-api';
import { courseStatusLabels, difficultyLabels } from './instructor-api';

export const inputClass = 'mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50';
export const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50';
export const secondaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
export const panelClass = 'rounded-2xl border border-gray-200 bg-white p-5 sm:p-6';

export function CourseFields({ value, categories, onChange }: {
  value: CourseInput;
  categories: Category[];
  onChange: (value: CourseInput) => void;
}) {
  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium text-gray-700">
        Tiêu đề
        <input required maxLength={160} className={inputClass} value={value.title}
          onChange={(event) => onChange({ ...value, title: event.target.value })} />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Mô tả
        <textarea required maxLength={10000} rows={4} className={inputClass} value={value.description}
          onChange={(event) => onChange({ ...value, description: event.target.value })} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-gray-700">
          Danh mục
          <select required className={inputClass} value={value.categoryId}
            onChange={(event) => onChange({ ...value, categoryId: event.target.value })}>
            <option value="">Chọn danh mục</option>
            {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Độ khó
          <select className={inputClass} value={value.difficulty}
            onChange={(event) => onChange({ ...value, difficulty: event.target.value as CourseInput['difficulty'] })}>
            {Object.entries(difficultyLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

const statusStyles = {
  DRAFT: [FileText, 'bg-gray-100 text-gray-700'],
  PENDING_REVIEW: [Clock3, 'bg-amber-100 text-amber-800'],
  REJECTED: [AlertCircle, 'bg-red-100 text-red-700'],
  PUBLISHED: [BookOpen, 'bg-emerald-100 text-emerald-800'],
  ARCHIVED: [LockKeyhole, 'bg-gray-100 text-gray-700'],
} as const;

export function CourseStatus({ status }: { status: CourseSummary['status'] }) {
  const [Icon, color] = statusStyles[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${color}`}>
    <Icon size={13} aria-hidden="true" />{courseStatusLabels[status]}
  </span>;
}

export function ErrorNotice({ message }: { message: string }) {
  return <p role="alert" className="whitespace-pre-line rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{message}</p>;
}
