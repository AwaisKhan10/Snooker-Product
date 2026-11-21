import { readFileSync } from "fs";
import { resolve } from "path";

for (const line of readFileSync(resolve(".env.local"), "utf8").split("\n")) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  process.env[m[1].trim()] = v;
}

const { initializeApp, cert, getApps } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");

const pk = process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n");
if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: pk,
    }),
    projectId: process.env.FIREBASE_PROJECT_ID,
  });
}

const db = getFirestore();
const snap = await db.doc("club/store").get();
const d = snap.data() || {};
console.log("FIRESTORE_OK", process.env.FIREBASE_PROJECT_ID);
console.log({
  customers: d.customers?.length ?? 0,
  sessions: d.sessions?.length ?? 0,
  payments: d.payments?.length ?? 0,
  products: d.products?.length ?? 0,
  tables: d.tables?.length ?? 0,
});
process.exit(0);
