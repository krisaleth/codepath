import { useState } from 'react';
import { Code2, Search } from 'lucide-react';
import { RowsSkeleton } from '../../components/common/Skeleton';
import type { FormEvent } from 'react';
import type { Category } from '../instructor/instructor-api';
import { ErrorNotice, inputClass, panelClass, primaryButton, secondaryButton } from '../instructor/course-fields';
import { adminApi, adminError, useAdminData } from './admin-api';
import type { AdminLanguages } from './admin-api';

const emptyLanguage = { runtime: '', id: '', name: '' };

export function AdminCatalog() {
  const catalog = useAdminData<Category[]>('/categories');
  const languages = useAdminData<AdminLanguages>('/languages');
  const [draft, setDraft] = useState<{ id?: string; name: string }>({ name: '' });
  const [languageDraft, setLanguageDraft] = useState(emptyLanguage);
  const [runtimeSearch, setRuntimeSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const runtimes = languages.data?.runtimes ?? [];
  const selectedRuntime = runtimes.find(({ id }) => id === languageDraft.runtime);
  const query = runtimeSearch.trim().toLowerCase();
  const matches = runtimes.filter(({ id, name }) => `${name} ${id}`.toLowerCase().includes(query));
  const visibleRuntimes = selectedRuntime && !matches.includes(selectedRuntime) ? [selectedRuntime, ...matches] : matches;
  const judge0Runtimes = visibleRuntimes.filter(({ source }) => source === 'judge0');
  const dockerRuntimes = visibleRuntimes.filter(({ source }) => source === 'docker');

  async function run(operation: () => Promise<unknown>, message: string) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await operation();
      setNotice(message);
    } catch (cause) {
      setError(adminError(cause));
    } finally {
      setBusy(false);
    }
  }

  function saveCategory(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const name = draft.name.trim();
      if (draft.id) await adminApi(`/categories/${encodeURIComponent(draft.id)}`, 'PUT', { name });
      else await adminApi('/categories', 'POST', { name });
      setDraft({ name: '' });
      catalog.refresh();
    }, draft.id ? 'Đã đổi tên danh mục.' : 'Đã thêm danh mục.');
  }

  function deleteCategory(category: Category) {
    if (!window.confirm(`Xóa danh mục ${category.name}?`)) return;
    void run(async () => {
      await adminApi(`/categories/${encodeURIComponent(category.id)}`, 'DELETE');
      if (draft.id === category.id) setDraft({ name: '' });
      catalog.refresh();
    }, 'Đã xóa danh mục.');
  }

  function toggleLanguage(language: AdminLanguages['items'][number]) {
    if (language.enabled && language.lessonsUsing > 0 &&
      !window.confirm(`${language.name} đang được dùng trong ${language.lessonsUsing} mục học. Tắt ngôn ngữ này?`)) return;
    void run(async () => {
      await adminApi(`/languages/${language.id}`, 'PATCH', { enabled: !language.enabled });
      languages.refresh();
    }, `Đã ${language.enabled ? 'tắt' : 'bật'} ${language.name}.`);
  }

  function selectRuntime(id: string) {
    const runtime = runtimes.find((option) => option.id === id);
    setLanguageDraft(runtime ? {
      runtime: id, id: languages.data?.items.some((option) => option.id === id) ? '' : id, name: runtime.name.slice(0, 80),
    } : emptyLanguage);
  }

  function addLanguage(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await adminApi('/languages', 'POST', languageDraft);
      setLanguageDraft(emptyLanguage);
      setRuntimeSearch('');
      languages.refresh();
    }, 'Đã thêm ngôn ngữ lập trình.');
  }

  return <section className="space-y-5">
    <h1 className="text-3xl font-bold tracking-tight">Danh mục và ngôn ngữ</h1>
    {error && <ErrorNotice message={error} />}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className={`${panelClass} space-y-4`}>
        <h2 className="text-lg font-semibold">Danh mục khóa học</h2>
        {catalog.error && <div className="space-y-2"><ErrorNotice message={catalog.error} /><button className={secondaryButton} onClick={catalog.refresh}>Tải lại</button></div>}
        {!catalog.data && !catalog.error && <RowsSkeleton label="Đang tải danh mục" />}
        {catalog.data && <>
          <form className="flex flex-wrap items-end gap-2" onSubmit={saveCategory}>
            <label className="grow text-sm font-medium">{draft.id ? 'Tên mới' : 'Tên danh mục mới'}
              <input className={inputClass} required maxLength={100} disabled={busy} value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <button className={primaryButton} disabled={busy || !draft.name.trim()}>{draft.id ? 'Lưu tên' : 'Thêm'}</button>
            {draft.id && <button type="button" className={secondaryButton} disabled={busy} onClick={() => setDraft({ name: '' })}>Hủy</button>}
          </form>
          <ul className="divide-y divide-gray-100">
            {catalog.data.map((category) => <li key={category.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="break-words text-sm font-medium">{category.name}</span>
              <div className="flex gap-2">
                <button className={secondaryButton} disabled={busy} onClick={() => setDraft(category)}>Đổi tên</button>
                <button className={secondaryButton} disabled={busy} onClick={() => deleteCategory(category)}>Xóa</button>
              </div>
            </li>)}
          </ul>
        </>}
      </section>
      <section className={`${panelClass} space-y-4`}>
        <h2 className="text-lg font-semibold">Ngôn ngữ lập trình</h2>
        {languages.error && <div className="space-y-2"><ErrorNotice message={languages.error} /><button className={secondaryButton} onClick={languages.refresh}>Tải lại</button></div>}
        {!languages.data && !languages.error && <RowsSkeleton label="Đang tải ngôn ngữ" />}
        {languages.data && <>
          <form className="rounded-xl border border-gray-200 bg-gray-50 p-3 sm:p-4" onSubmit={addLanguage}>
            <fieldset className="space-y-3" disabled={busy}>
              <legend className="mb-2 text-sm font-semibold">Thêm ngôn ngữ</legend>
              {languages.data.judge0Status === 'unavailable' && <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-amber-800">
                <p>Chưa tải được danh sách từ Judge0.</p>
                <button type="button" className={secondaryButton} onClick={languages.refresh}>Tải lại</button>
              </div>}
              <label className="block text-sm font-medium">Tìm bộ chạy
                <span className="relative mt-1 block">
                  <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input type="search" placeholder="Ví dụ Python, Java hoặc Rust" className={`${inputClass} mt-0 pl-9`} value={runtimeSearch}
                    onChange={(event) => setRuntimeSearch(event.target.value)} />
                </span>
              </label>
              <label className="block text-sm font-medium">Phiên bản bộ chạy
                <select required className={inputClass} value={languageDraft.runtime} onChange={(event) => selectRuntime(event.target.value)}>
                  <option value="">Chọn ngôn ngữ và phiên bản</option>
                  {judge0Runtimes.length > 0 && <optgroup label="Judge0">
                    {judge0Runtimes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </optgroup>}
                  {dockerRuntimes.length > 0 && <optgroup label="Docker">
                    {dockerRuntimes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </optgroup>}
                </select>
              </label>
              {query && matches.length === 0 && <p role="status" className="text-sm text-gray-600">Không tìm thấy bộ chạy phù hợp.</p>}
              {selectedRuntime && <p className="flex items-center gap-1.5 text-xs text-gray-600">
                <Code2 size={14} aria-hidden="true" />{selectedRuntime.source === 'judge0' ? 'Judge0' : 'Docker'} · Bộ nhớ tối thiểu {selectedRuntime.minimumMemoryMb} MB
              </p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="min-w-0 text-sm font-medium">Tên hiển thị
                  <input required maxLength={80} className={inputClass} value={languageDraft.name}
                    onChange={(event) => setLanguageDraft({ ...languageDraft, name: event.target.value })} />
                </label>
                <label className="min-w-0 text-sm font-medium">Mã ngôn ngữ
                  <input required maxLength={32} pattern="[a-z][a-z0-9\-]{0,31}" title="Chữ thường, số và dấu gạch ngang" className={inputClass} value={languageDraft.id}
                    onChange={(event) => setLanguageDraft({ ...languageDraft, id: event.target.value })} />
                </label>
              </div>
              <button className={primaryButton} disabled={!selectedRuntime}>Thêm ngôn ngữ</button>
            </fieldset>
          </form>
          <ul className="divide-y divide-gray-100">
            {languages.data.items.map((language) => <li key={language.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-semibold">{language.name}</p>
                <p className="text-xs text-gray-600">{language.enabled ? 'Đang bật' : 'Đã tắt'} · {language.lessonsUsing} mục học</p>
                <p className="break-words text-xs text-gray-600">{language.id} · {language.source === 'judge0' ? 'Judge0' : 'Docker'} · {language.runtimeName}</p>
              </div>
              <button className={secondaryButton} disabled={busy} onClick={() => toggleLanguage(language)}>
                {language.enabled ? 'Tắt' : 'Bật'}
              </button>
            </li>)}
          </ul>
          <div className="space-y-2 border-t border-gray-200 pt-4 text-sm text-gray-700">
            <h3 className="font-semibold">Giới hạn sandbox</h3>
            <p>Mã nguồn {languages.data.limits.maxCodeBytes / 1024} KiB · Đầu ra {languages.data.limits.outputLimitBytes / 1024} KiB</p>
            <p>Thời gian mặc định {languages.data.limits.defaultTimeLimitMs} ms, tối đa {languages.data.limits.maxTimeLimitMs} ms</p>
            <p>Bộ nhớ mặc định {languages.data.limits.defaultMemoryMb} MB, tối đa {languages.data.limits.maxMemoryMb} MB</p>
          </div>
        </>}
      </section>
    </div>
  </section>;
}
