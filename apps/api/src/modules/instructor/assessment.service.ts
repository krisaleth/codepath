import { createHash, randomUUID } from 'node:crypto';
import type { DocumentReference, DocumentSnapshot, Transaction } from 'firebase-admin/firestore';
import { db } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { AssessmentInput } from './assessment.schema.js';
import { lessonInputSchema } from './course.schema.js';
import type { LessonInput } from './course.schema.js';
import { courses, readOwnedCourse, requireEditable } from './course.service.js';

type SourceItem = {
  lessonId: string;
  lessonTitle: string;
} & (
  | { kind: 'QUIZ'; questionIndex: number; content: Extract<LessonInput, { type: 'QUIZ' }>['questions'][number] }
  | { kind: 'CODING'; content: Extract<LessonInput, { type: 'CODING' }> }
);
type AssessmentItem = SourceItem & { id: string; points: number };
export type AssessmentDocument = Omit<AssessmentInput, 'items'> & { items: AssessmentItem[] };

function sourceChoices(lesson: LessonInput, lessonId: string, reviewIssues: string[]): SourceItem[] {
  const source = { lessonId, lessonTitle: lesson.title };
  if (lesson.type === 'QUIZ' && lesson.assessmentOnly) {
    return lesson.questions.map((content, questionIndex) => ({ ...source, kind: 'QUIZ', questionIndex, content }));
  }
  if (lesson.type === 'CODING' && reviewIssues.length === 0) {
    return [{ ...source, kind: 'CODING', content: lesson }];
  }
  return [];
}

function fingerprint(source: SourceItem) {
  return createHash('sha256').update(JSON.stringify(source)).digest('hex');
}

function itemLabel(source: SourceItem) {
  return source.kind === 'QUIZ' ? source.content.prompt : source.content.title;
}

export function readAssessment(snapshot: DocumentSnapshot) {
  const assessment = snapshot.data() as AssessmentDocument | undefined;
  if (!assessment) throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Bài đánh giá không tồn tại.');
  return assessment;
}

function attemptsFor(id: string) {
  return db.collection('assessment_attempts').where('assessmentId', '==', id).limit(1);
}

function serializeAssessment(id: string, assessment: AssessmentDocument, locked: boolean) {
  return {
    ...assessment, id, locked,
    items: assessment.items.map((item) => ({
      id: item.id, points: item.points, kind: item.kind, lessonId: item.lessonId,
      questionIndex: item.kind === 'QUIZ' ? item.questionIndex : undefined,
      lessonTitle: item.lessonTitle, title: itemLabel(item),
    })),
  };
}

export async function listAssessmentSources(ownerId: string, courseId: string) {
  const ref = courses.doc(courseId);
  const course = readOwnedCourse(await ref.get(), ownerId);
  const outline = course.sections.flatMap((section) => section.lessons);
  const eligible = outline.filter((lesson) => lesson.assessmentOnly || (lesson.type === 'CODING' && lesson.reviewIssues.length === 0));
  if (eligible.length === 0) return [];
  const summaries = new Map(eligible.map((lesson) => [lesson.id, lesson]));
  const snapshots = await db.getAll(...eligible.map(({ id }) => ref.collection('lessons').doc(id)));
  return snapshots.flatMap((lesson) => {
    if (!lesson.exists) return [];
    return sourceChoices(lessonInputSchema.parse(lesson.data()), lesson.id, summaries.get(lesson.id)!.reviewIssues)
      .map((source) => ({
        lessonId: source.lessonId, lessonTitle: source.lessonTitle, title: itemLabel(source), kind: source.kind,
        questionIndex: source.kind === 'QUIZ' ? source.questionIndex : undefined,
        fingerprint: fingerprint(source),
      }));
  });
}

export async function listAssessments(ownerId: string, courseId: string) {
  const ref = courses.doc(courseId);
  readOwnedCourse(await ref.get(), ownerId);
  const snapshot = await ref.collection('assessments').select('title', 'opensAt', 'closesAt').get();
  return snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
}

export async function getAssessment(ownerId: string, courseId: string, assessmentId: string) {
  const ref = courses.doc(courseId);
  readOwnedCourse(await ref.get(), ownerId);
  const assessment = readAssessment(await ref.collection('assessments').doc(assessmentId).get());
  const attempts = await attemptsFor(assessmentId).get();
  return serializeAssessment(assessmentId, assessment, !attempts.empty);
}

async function copyItems(
  transaction: Transaction, courseRef: DocumentReference,
  outline: ReturnType<typeof readOwnedCourse>['sections'][number]['lessons'],
  selections: AssessmentInput['items'], previous: AssessmentItem[],
) {
  const byLesson = new Map<string, SourceItem[]>();
  const copied: AssessmentItem[] = [];
  const selected = new Set<string>();
  for (const selection of selections) {
    let item: AssessmentItem;
    if ('id' in selection) {
      const existing = previous.find((candidate) => candidate.id === selection.id);
      if (!existing) throw new AppError(409, 'ASSESSMENT_ITEM_NOT_FOUND', 'Câu hỏi đã thay đổi. Hãy tải lại bài đánh giá.');
      item = { ...existing, points: selection.points };
    } else {
      if (!byLesson.has(selection.lessonId)) {
        const summary = outline.find((lesson) => lesson.id === selection.lessonId);
        if (!summary) throw new AppError(409, 'ASSESSMENT_SOURCE_CHANGED', 'Mục học đã thay đổi. Hãy tải lại danh sách nguồn.');
        const snapshot = await transaction.get(courseRef.collection('lessons').doc(selection.lessonId));
        const input = lessonInputSchema.parse(snapshot.data());
        byLesson.set(selection.lessonId, sourceChoices(input, snapshot.id, summary.reviewIssues));
      }
      const source = byLesson.get(selection.lessonId)!.find((candidate) =>
        (candidate.kind === 'QUIZ' ? candidate.questionIndex : undefined) === selection.questionIndex &&
        fingerprint(candidate) === selection.fingerprint);
      if (!source) throw new AppError(409, 'ASSESSMENT_SOURCE_CHANGED', 'Mục học đã thay đổi hoặc chưa đủ điều kiện nhập.');
      item = { ...source, id: randomUUID(), points: selection.points };
    }
    const sourceKey = `${item.lessonId}/${item.kind === 'QUIZ' ? item.questionIndex : 'coding'}`;
    if (selected.has(sourceKey)) throw new AppError(400, 'DUPLICATE_ASSESSMENT_ITEM', 'Mỗi câu hỏi hoặc bài tập chỉ được chọn một lần.');
    selected.add(sourceKey);
    copied.push(item);
  }
  return copied;
}

export async function saveAssessment(ownerId: string, courseId: string, input: AssessmentInput, assessmentId?: string) {
  const courseRef = courses.doc(courseId);
  const ref = courseRef.collection('assessments').doc(assessmentId ?? randomUUID());
  return db.runTransaction(async (transaction) => {
    const course = readOwnedCourse(await transaction.get(courseRef), ownerId);
    requireEditable(course);
    const previous = assessmentId ? readAssessment(await transaction.get(ref)) : null;
    if (previous && !(await transaction.get(attemptsFor(ref.id))).empty) {
      throw new AppError(409, 'ASSESSMENT_LOCKED', 'Bài đánh giá đã có lần làm. Bạn chỉ có thể gia hạn ngày đóng.');
    }
    const outline = course.sections.flatMap((section) => section.lessons);
    const items = await copyItems(transaction, courseRef, outline, input.items, previous?.items ?? []);
    const assessment = { ...input, items };
    if (Buffer.byteLength(JSON.stringify(assessment), 'utf8') > 600 * 1024) {
      throw new AppError(422, 'ASSESSMENT_TOO_LARGE', 'Bản sao nội dung bài đánh giá vượt quá 600 KiB.');
    }
    transaction.set(ref, assessment);
    return serializeAssessment(ref.id, assessment, false);
  });
}

export async function extendAssessment(ownerId: string, courseId: string, assessmentId: string, closesAt: string) {
  const courseRef = courses.doc(courseId);
  const ref = courseRef.collection('assessments').doc(assessmentId);
  return db.runTransaction(async (transaction) => {
    const course = readOwnedCourse(await transaction.get(courseRef), ownerId);
    requireEditable(course);
    const assessment = readAssessment(await transaction.get(ref));
    if (Date.parse(closesAt) <= Date.parse(assessment.closesAt)) {
      throw new AppError(422, 'INVALID_ASSESSMENT_EXTENSION', 'Ngày đóng mới phải sau ngày đóng hiện tại.');
    }
    const locked = !(await transaction.get(attemptsFor(assessmentId))).empty;
    transaction.update(ref, { closesAt });
    return serializeAssessment(assessmentId, { ...assessment, closesAt }, locked);
  });
}
