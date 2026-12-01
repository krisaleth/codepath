import { FieldPath } from 'firebase-admin/firestore';
import type { DocumentSnapshot, Transaction } from 'firebase-admin/firestore';
import { db, Timestamp } from '../../db/firestore.js';
import { AppError } from '../../errors/AppError.js';
import type { UserDocument, UserRole } from '../../types/auth.types.js';

const users = db.collection('users');
const pageSize = 25;
const scanSize = 125;

export async function requireActiveAdmin(transaction: Transaction, id: string) {
  const actor = await transaction.get(users.doc(id));
  if (actor.get('role') !== 'ADMIN' || actor.get('isActive') !== true) {
    throw new AppError(403, 'ADMIN_REQUIRED', 'Chức năng chỉ dành cho quản trị viên đang hoạt động.');
  }
}

function userSummary(document: DocumentSnapshot) {
  const user = document.data() as UserDocument;
  return {
    id: document.id, email: user.email, displayName: user.displayName, role: user.role,
    isActive: user.isActive, createdAt: user.createdAt?.toDate().toISOString() ?? null,
  };
}

function searchKey(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/đ/g, 'd');
}

export async function listUsers(filters: { role?: UserRole; active?: boolean; q?: string; after?: string }) {
  let query = users.select('email', 'displayName', 'role', 'isActive', 'createdAt').orderBy(FieldPath.documentId());
  if (filters.role) query = query.where('role', '==', filters.role);
  else if (filters.active !== undefined) query = query.where('isActive', '==', filters.active);
  if (filters.after) query = query.startAfter(filters.after);

  const result = await query.limit(scanSize + 1).get();
  const search = searchKey(filters.q ?? '');
  const matching = [];
  let consumed = 0;
  for (const document of result.docs.slice(0, scanSize)) {
    consumed += 1;
    const user = userSummary(document);
    if (filters.active !== undefined && user.isActive !== filters.active) continue;
    if (search && !searchKey(`${user.displayName} ${user.email}`).includes(search)) continue;
    matching.push(user);
    if (matching.length === pageSize) break;
  }
  const next = result.docs.length > consumed ? result.docs[consumed - 1].id : null;
  return { items: matching, next };
}

export async function setUserActivity(actorId: string, userId: string, isActive: boolean) {
  if (!isActive && actorId === userId) {
    throw new AppError(409, 'CANNOT_DISABLE_SELF', 'Bạn không thể vô hiệu hóa tài khoản của mình.');
  }
  return db.runTransaction(async (transaction) => {
    // Reading the active actor also prevents two admins from disabling each other concurrently.
    await requireActiveAdmin(transaction, actorId);
    const target = users.doc(userId);
    const snapshot = await transaction.get(target);
    if (!snapshot.exists) throw new AppError(404, 'USER_NOT_FOUND', 'Tài khoản không tồn tại.');
    const current = userSummary(snapshot);
    if (current.isActive === isActive) return current;

    const changes = { isActive, updatedAt: Timestamp.now() };
    const sessionVersion = (snapshot.get('sessionVersion') as number | undefined) ?? 0;
    transaction.update(target, isActive ? changes : { ...changes, sessionVersion: sessionVersion + 1 });
    return { ...current, isActive };
  });
}
