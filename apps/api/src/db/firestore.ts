import admin from 'firebase-admin';
import { env } from '../config/env.js';

/**
 * Requirements §1.2 & §1.3:
 * Cloud Firestore accessed strictly through Firebase Admin SDK.
 * Security Rules deny all direct client access (BR-05, BR-09).
 */
if (!admin.apps.length) {
  if (env.FIRESTORE_EMULATOR_HOST) {
    process.env.FIRESTORE_EMULATOR_HOST = env.FIRESTORE_EMULATOR_HOST;
  }

  admin.initializeApp({
    projectId: env.FIREBASE_PROJECT_ID,
  });
}

export const db = admin.firestore();
export const FieldValue = admin.firestore.FieldValue;
export const Timestamp = admin.firestore.Timestamp;
