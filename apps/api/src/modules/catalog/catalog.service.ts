import { languageRuntimes } from '@codepath/sandbox-runner';
import type { SupportedLanguage } from '@codepath/sandbox-runner';
import type { DocumentSnapshot, Transaction } from 'firebase-admin/firestore';
import { db } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { builtinLanguageIds, isBuiltinLanguage, runtimeAvailable, runtimeDetails } from './catalog.config.js';
import type { LanguageId } from './catalog.config.js';

export const categories = db.collection('categories');
export const languageSettings = db.collection('settings').doc('languages');
export const registeredLanguages = db.collection('programming_languages');
export const defaultCategory = { id: 'programming', name: 'Lập trình' };

export function readCategory(snapshot: DocumentSnapshot) {
  if (snapshot.get('deleted') === true) return null;
  if (snapshot.exists) return { id: snapshot.id, name: snapshot.get('name') as string };
  return snapshot.id === defaultCategory.id ? defaultCategory : null;
}

export async function listCategories() {
  const snapshot = await categories.get();
  const items = snapshot.docs.flatMap((document) => {
    const category = readCategory(document);
    return category ? [category] : [];
  });
  if (!snapshot.docs.some(({ id }) => id === defaultCategory.id)) items.push(defaultCategory);
  return items.sort((first, second) => first.name.localeCompare(second.name, 'vi'));
}

export async function requireCategory(transaction: Transaction, categoryId: string) {
  if (!readCategory(await transaction.get(categories.doc(categoryId)))) {
    throw new AppError(400, 'CATEGORY_NOT_FOUND', 'Danh mục đã chọn không còn tồn tại.');
  }
}

export function readRegisteredLanguage(snapshot: DocumentSnapshot) {
  if (!snapshot.exists) return null;
  const { name, runtime, enabled, judge0Name } = snapshot.data() as { name: string; runtime: SupportedLanguage; enabled: boolean; judge0Name?: string };
  return { id: snapshot.id, name, runtime, enabled, ...runtimeDetails(runtime, judge0Name) };
}

export async function listLanguages() {
  const [settings, custom] = await Promise.all([languageSettings.get(), registeredLanguages.get()]);
  return [
    ...builtinLanguageIds.map((runtime) => ({ id: runtime, runtime, name: languageRuntimes[runtime].name,
      enabled: settings.get(runtime) !== false, ...runtimeDetails(runtime) })),
    ...custom.docs.flatMap((snapshot) => readRegisteredLanguage(snapshot) ?? []),
  ].map((option) => ({
    ...option, enabled: option.enabled && runtimeAvailable(option.runtime),
  }));
}

export async function runtimeForLanguage(id: LanguageId, transaction?: Transaction): Promise<SupportedLanguage> {
  if (isBuiltinLanguage(id)) return id;
  const ref = registeredLanguages.doc(id);
  const option = readRegisteredLanguage(await (transaction ? transaction.get(ref) : ref.get()));
  if (!option) throw new AppError(422, 'LANGUAGE_NOT_FOUND', 'Ngôn ngữ này chưa được đăng ký.');
  return option.runtime;
}

export async function withLanguageDetails<T extends { language: LanguageId }>(entries: T[], transaction?: Transaction) {
  const ids = [...new Set(entries.map(({ language }) => language).filter((id) => typeof id === 'string' && !isBuiltinLanguage(id)))];
  const refs = ids.map((id) => registeredLanguages.doc(id));
  const snapshots = refs.length ? await (transaction ? transaction.getAll(...refs) : db.getAll(...refs)) : [];
  const custom = new Map(snapshots.map((snapshot) => [snapshot.id, readRegisteredLanguage(snapshot)]));
  return entries.map((entry) => {
    const id = entry.language;
    const option = isBuiltinLanguage(id) ? languageRuntimes[id] : custom.get(id);
    return option ? { ...entry, name: option.name, editorLanguage: option.editorLanguage } : entry;
  });
}

export async function requireEnabledLanguages(
  transaction: Transaction, selected: LanguageId[], previouslySelected: LanguageId[] = [],
) {
  const customIds = selected.filter((id) => !isBuiltinLanguage(id));
  const [settings, ...documents] = await transaction.getAll(languageSettings, ...customIds.map((id) => registeredLanguages.doc(id)));
  const custom = new Map(documents.map((document) => [document.id, readRegisteredLanguage(document)]));
  for (const id of selected) {
    const standard = isBuiltinLanguage(id);
    const option = custom.get(id);
    if (!standard && !option) throw new AppError(422, 'LANGUAGE_NOT_FOUND', 'Ngôn ngữ này chưa được đăng ký.', [id]);
    const enabled = standard ? settings.get(id) !== false : option?.enabled && runtimeAvailable(option.runtime);
    if (!enabled && !previouslySelected.includes(id)) {
      throw new AppError(422, 'LANGUAGE_DISABLED', 'Ngôn ngữ đã bị tắt.', [standard ? languageRuntimes[id].name : option!.name]);
    }
  }
}
