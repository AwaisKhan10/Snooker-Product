/**
 * Restore club/store from a backup document.
 *
 * List:
 *   node scripts/restore-firebase-backup.mjs --list
 * Restore daily:
 *   CONFIRM_RESTORE=YES node scripts/restore-firebase-backup.mjs --daily 2026-12-11
 * Restore event backup id:
 *   CONFIRM_RESTORE=YES node scripts/restore-firebase-backup.mjs --id <backupDocId>
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

const envPath = [resolve(".env.local"), resolve(".env")].find((p) => existsSync(p));
if (!envPath) throw new Error("No .env or .env.local found");
for (const line of readFileSync(envPath, "utf8").split("\n")) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  process.env[m[1].trim()] = v;
}

const { initializeApp, cert, getApps } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
const pk = String(process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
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
const args = process.argv.slice(2);
const list = args.includes("--list");
const dailyIdx = args.indexOf("--daily");
const idIdx = args.indexOf("--id");
const daily = dailyIdx >= 0 ? args[dailyIdx + 1] : null;
const id = idIdx >= 0 ? args[idIdx + 1] : null;

if (list) {
  const dailySnaps = await db.collection("club_daily_backups").orderBy("day", "desc").limit(20).get();
  const eventSnaps = await db.collection("club_backups").orderBy("savedAt", "desc").limit(20).get();
  console.log("DAILY BACKUPS");
  for (const d of dailySnaps.docs) console.log(d.id, d.data().counts);
  console.log("EVENT BACKUPS");
  for (const d of eventSnaps.docs) console.log(d.id, d.data().reason, d.data().counts);
  process.exit(0);
}

if (!daily && !id) {
  console.error("Use --list, or --daily YYYY-MM-DD, or --id <backupId>");
  process.exit(1);
}

if (process.env.CONFIRM_RESTORE !== "YES") {
  console.error("REFUSED: set CONFIRM_RESTORE=YES to restore into production club/store");
  process.exit(1);
}

const snap = daily
  ? await db.collection("club_daily_backups").doc(daily).get()
  : await db.collection("club_backups").doc(id).get();

if (!snap.exists) {
  console.error("Backup not found");
  process.exit(1);
}

const payload = snap.data();
const store = payload.store;
if (!store) {
  console.error("Backup has no store payload");
  process.exit(1);
}

const current = (await db.doc("club/store").get()).data() || {};
const backupId = new Date().toISOString().replace(/[:.]/g, "-");
await db.collection("club_backups").doc(`pre-restore_${backupId}`).set({
  savedAt: new Date().toISOString(),
  reason: "pre-restore",
  counts: {
    payments: current.payments?.length ?? 0,
    sessions: current.sessions?.length ?? 0,
    products: current.products?.length ?? 0,
  },
  store: current,
});

await db.doc("club/store").set(store);
console.log("RESTORED_OK", daily || id, {
  payments: store.payments?.length ?? 0,
  sessions: store.sessions?.length ?? 0,
  products: store.products?.length ?? 0,
  customers: store.customers?.length ?? 0,
});
process.exit(0);
