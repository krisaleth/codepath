import { db } from '../src/db/firestore.js';

export async function clearFirestore(): Promise<void> {
  // If running against emulator, clear the collections
  const collections = ['users', 'emails', 'refresh_tokens'];
  for (const collName of collections) {
    const snapshot = await db.collection(collName).get();
    const batch = db.batch();
    snapshot.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });
    if (snapshot.size > 0) {
      await batch.commit();
    }
  }
}
