import { AggregateField, FieldPath, Timestamp } from 'firebase-admin/firestore';
import type { DocumentReference, Query } from 'firebase-admin/firestore';
import { db } from '../../db/firestore.js';
import { courseStatuses, courses } from '../instructor/course.service.js';

const roles = ['LEARNER', 'INSTRUCTOR', 'ADMIN'] as const;
const verdicts = [
  'ACCEPTED', 'PARTIAL', 'WRONG_ANSWER', 'COMPILE_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED',
  'MEMORY_LIMIT_EXCEEDED', 'OUTPUT_LIMIT_EXCEEDED', 'INTERNAL_ERROR',
] as const;
const submissions = db.collection('submissions');
const enrollments = db.collection('enrollments');
const users = db.collection('users');
const activityDays = 30;
const dayMs = 86_400_000;
const vietnamOffsetMs = 7 * 3_600_000;

function documentId(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && !value.includes('/') && value !== '.' && value !== '..'
    ? value : null;
}

async function count(query: Query) {
  return (await query.count().get()).data().count;
}

async function countsBy<Key extends string>(query: Query, field: string, values: readonly Key[]) {
  return Promise.all(values.map(async (value) => ({ value, count: await count(query.where(field, '==', value)) })));
}

async function getDailyActivity(now: number) {
  const today = Math.floor((now + vietnamOffsetMs) / dayMs);
  const firstDay = today - activityDays + 1;
  const start = Timestamp.fromMillis(firstDay * dayMs - vietnamOffsetMs);
  const end = Timestamp.fromMillis(now);
  const points = Array.from({ length: activityDays }, (_, index) => ({
    date: new Date((firstDay + index) * dayMs).toISOString().slice(0, 10),
    submissions: 0,
    enrollments: 0,
  }));
  const createdRows = (query: Query) => query.where('createdAt', '>=', start).where('createdAt', '<=', end).select('createdAt').get();
  const [submitted, enrolled] = await Promise.all([createdRows(submissions), createdRows(enrollments)]);
  for (const [field, rows] of [['submissions', submitted], ['enrollments', enrolled]] as const) {
    for (const row of rows.docs) {
      const created = row.get('createdAt');
      if (!(created instanceof Timestamp)) continue;
      const index = Math.floor((created.toMillis() + vietnamOffsetMs) / dayMs) - firstDay;
      if (points[index]) points[index][field]++;
    }
  }
  return points;
}

export async function getAdminStats() {
  const now = Date.now();
  const [usersByRole, activeUsers, coursesByStatus, enrollmentCount, submissionCount, submissionsByVerdict, queued, running, grading, activity] = await Promise.all([
    countsBy(users, 'role', roles),
    count(users.where('isActive', '==', true)),
    countsBy(courses, 'status', courseStatuses),
    count(enrollments),
    count(submissions),
    countsBy(submissions, 'verdict', verdicts),
    count(submissions.where('status', '==', 'QUEUED')),
    count(submissions.where('status', '==', 'RUNNING')),
    submissions.aggregate({ average: AggregateField.average('gradingDurationMs') }).get(),
    getDailyActivity(now),
  ]);
  return {
    usersByRole, activeUsers, coursesByStatus, enrollments: enrollmentCount, submissionCount, submissionsByVerdict,
    queue: { queued, running },
    averageGradingDurationMs: grading.data().average,
    activity, updatedAt: new Date(now).toISOString(),
  };
}

export async function listFailedSubmissions(after?: string, courseId?: string) {
  const size = 25;
  const failed = submissions.where('verdict', '==', 'INTERNAL_ERROR');
  let query = (courseId ? failed.where('courseId', '==', courseId) : failed).orderBy(FieldPath.documentId())
    .select('courseId', 'lessonId', 'userId', 'createdAt', 'gradingDurationMs', 'queueAttempt', 'status').limit(size + 1);
  if (after) query = query.startAfter(after);
  const result = await query.get();
  const references = new Map<string, DocumentReference>();
  function addLookup(ref: DocumentReference) {
    references.set(ref.path, ref);
    return ref.path;
  }
  const rows = result.docs.slice(0, size).map((document) => {
    const courseId = documentId(document.get('courseId'));
    const lessonId = documentId(document.get('lessonId'));
    const userId = documentId(document.get('userId'));
    const course = courseId ? courses.doc(courseId) : null;
    return {
      document, courseId, userId,
      coursePath: course && addLookup(course),
      lessonPath: course && lessonId ? addLookup(course.collection('lessons').doc(lessonId)) : null,
      userPath: userId ? addLookup(db.collection('users').doc(userId)) : null,
    };
  });
  const snapshots = references.size ? await db.getAll(...references.values(), { fieldMask: ['title', 'displayName'] }) : [];
  const labels = new Map(snapshots.map((snapshot) => [snapshot.ref.path, snapshot.get('title') ?? snapshot.get('displayName')]));
  function label(path: string | null): string | null {
    const value = path ? labels.get(path) : undefined;
    return typeof value === 'string' && value.trim() ? value : null;
  }
  const items = rows.map(({ document, courseId, userId, coursePath, lessonPath, userPath }) => {
    const createdAt = document.get('createdAt');
    return {
      id: document.id, courseId, userId,
      courseTitle: label(coursePath),
      lessonTitle: label(lessonPath),
      userName: label(userPath),
      createdAt: createdAt instanceof Timestamp ? createdAt.toDate().toISOString() : null,
      gradingDurationMs: document.get('gradingDurationMs') ?? null,
      canRejudge: document.get('status') === 'COMPLETED' && Number.isInteger(document.get('queueAttempt')),
    };
  });
  return { items, next: result.size > size ? items[size - 1].id : null };
}
