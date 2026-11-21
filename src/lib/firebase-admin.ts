import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

function privateKey() {
  const raw = process.env.FIREBASE_PRIVATE_KEY;
  if (!raw) {
    throw new Error("Server misconfigured: FIREBASE_PRIVATE_KEY is missing on Vercel");
  }
  return raw.replace(/\\n/g, "\n");
}

function getApp(): App {
  if (getApps().length) return getApps()[0]!;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  if (!projectId || !clientEmail) {
    throw new Error("Server misconfigured: FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL missing on Vercel");
  }
  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: privateKey(),
    }),
    projectId,
  });
}

export function adminDb(): Firestore {
  return getFirestore(getApp());
}
