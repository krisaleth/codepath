import { randomUUID } from 'node:crypto';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import { isStaticRuntime, judge0LanguageId, runtimeIds } from '@codepath/sandbox-runner';
import type { Judge0Runtime, SupportedLanguage } from '@codepath/sandbox-runner';
import { courses } from '../instructor/course.service.js';
import { isBuiltinLanguage, runtimeAvailable, runtimeDetails, sandboxLimits } from '../catalog/catalog.config.js';
import type { LanguageId } from '../catalog/catalog.config.js';
import { categories, defaultCategory, languageSettings, listLanguages, readCategory, registeredLanguages } from '../catalog/catalog.service.js';
import { requireActiveAdmin } from './admin-users.service.js';
import { listJudge0Languages, requireJudge0Language } from '../sandbox/judge0-catalog.js';

function key(name: string) {
  return name.normalize('NFKC').toLowerCase();
}

export async function saveCategory(actorId: string, name: string, categoryId?: string) {
  const ref = categories.doc(categoryId ?? randomUUID());
  return db.runTransaction(async (transaction) => {
    await requireActiveAdmin(transaction, actorId);
    if (categoryId && !readCategory(await transaction.get(ref))) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Danh mục không tồn tại.');
    }
    const snapshot = await transaction.get(categories.select('name', 'deleted'));
    const items = snapshot.docs.map(readCategory).filter((item) => item !== null);
    if (!snapshot.docs.some(({ id }) => id === defaultCategory.id)) items.push(defaultCategory);
    if (items.some((item) => item.id !== ref.id && key(item.name) === key(name))) {
      throw new AppError(409, 'CATEGORY_NAME_EXISTS', 'Tên danh mục đã được sử dụng.');
    }
    transaction.set(ref, { name, updatedAt: Timestamp.now() });
    return { id: ref.id, name };
  });
}

export async function deleteCategory(actorId: string, categoryId: string) {
  await db.runTransaction(async (transaction) => {
    await requireActiveAdmin(transaction, actorId);
    const ref = categories.doc(categoryId);
    if (!readCategory(await transaction.get(ref))) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Danh mục không tồn tại.');
    }
    const used = await transaction.get(courses.where('categoryId', '==', categoryId).limit(1).select());
    if (!used.empty) {
      throw new AppError(409, 'CATEGORY_IN_USE', 'Danh mục đang được sử dụng trong khóa học.');
    }
    if (categoryId === defaultCategory.id) transaction.set(ref, { deleted: true });
    else transaction.delete(ref);
  });
}

export async function getAdminLanguages() {
  const [options, lessons, judge0] = await Promise.all([
    listLanguages(),
    db.collectionGroup('lessons').select('languages').get(),
    listJudge0Languages(),
  ]);
  const usage = new Map(options.map(({ id }) => [id, 0]));
  for (const lesson of lessons.docs) {
    const languages = lesson.get('languages') as { language: LanguageId }[] | undefined;
    for (const { language } of languages ?? []) {
      if (usage.has(language)) usage.set(language, (usage.get(language) ?? 0) + 1);
    }
  }
  return {
    items: options.map((language) => ({ ...language, lessonsUsing: usage.get(language.id) ?? 0 })),
    runtimes: [
      ...judge0.languages.map(({ id, name }) => ({ id: `judge0-${id}` as Judge0Runtime, name })),
      ...runtimeIds.filter((runtime) => !judge0LanguageId(runtime)).map((id) => ({ id, name: undefined })),
    ].map(({ id, name }) => {
      const details = runtimeDetails(id, name);
      return { id, name: details.runtimeName, source: details.source, minimumMemoryMb: details.minimumMemoryMb };
    }),
    judge0Status: judge0.status,
    limits: sandboxLimits,
  };
}

export async function registerLanguage(actorId: string, input: { id: LanguageId; name: string; runtime: SupportedLanguage }) {
  const { id, name, runtime } = input;
  if (!runtimeAvailable(runtime)) throw new AppError(422, 'RUNTIME_UNAVAILABLE', 'Bộ chạy này chưa được cấu hình.');
  const judge0Id = isStaticRuntime(runtime) ? undefined : judge0LanguageId(runtime);
  const judge0Name = judge0Id ? (await requireJudge0Language(judge0Id)).name : undefined;
  const ref = registeredLanguages.doc(id);
  const option = { name, runtime, enabled: true };
  await db.runTransaction(async (transaction) => {
    await requireActiveAdmin(transaction, actorId);
    if (isBuiltinLanguage(id) || (await transaction.get(ref)).exists) {
      throw new AppError(409, 'LANGUAGE_ID_EXISTS', 'Mã ngôn ngữ đã được sử dụng.');
    }
    transaction.create(ref, { ...option, ...(judge0Name ? { judge0Name } : {}), createdAt: Timestamp.now() });
  });
  return { id, ...option, ...runtimeDetails(runtime, judge0Name) };
}

export async function setLanguageEnabled(actorId: string, language: LanguageId, enabled: boolean) {
  await db.runTransaction(async (transaction) => {
    await requireActiveAdmin(transaction, actorId);
    if (isBuiltinLanguage(language)) {
      transaction.set(languageSettings, { [language]: enabled, updatedAt: Timestamp.now() }, { merge: true });
    } else {
      const ref = registeredLanguages.doc(language);
      if (!(await transaction.get(ref)).exists) throw new AppError(404, 'LANGUAGE_NOT_FOUND', 'Ngôn ngữ này chưa được đăng ký.');
      transaction.update(ref, { enabled, updatedAt: Timestamp.now() });
    }
  });
  return { id: language, enabled };
}
