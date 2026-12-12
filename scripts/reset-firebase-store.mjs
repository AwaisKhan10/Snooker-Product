/**
 * DANGER — wipes club transactional data in Firebase.
 * Production lock: requires CONFIRM_RESET=YES
 *
 * Usage:
 *   CONFIRM_RESET=YES node scripts/reset-firebase-store.mjs
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

if (process.env.CONFIRM_RESET !== "YES") {
  console.error("REFUSED: reset-firebase-store would wipe production data.");
  console.error("If you really mean it, run: CONFIRM_RESET=YES node scripts/reset-firebase-store.mjs");
  process.exit(1);
}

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

const now = new Date().toISOString();
const empty = {
  settings: {
    clubName: "Peshawar Snooker Lounge",
    address: "Peshawar",
    phone: "",
    currency: "Rs.",
    defaultHourlyRate: 500,
    taxPercent: 0,
    billingMethod: "PER_MINUTE",
    receiptFooter: "Thank you for playing. Come again!",
  },
  users: [
    {
      id: "usr-owner",
      name: "Club Owner",
      email: "zari@gmail.com",
      role: "ADMIN",
      active: true,
      password: "Owner@1234",
      createdAt: now,
    },
  ],
  customers: [],
  tables: [1, 2, 3, 4].map((n) => ({
    id: `tbl-${n}`,
    name: `Table ${n}`,
    type: "Standard",
    hourlyRate: 500,
    status: "AVAILABLE",
    notes: null,
    sortOrder: n,
  })),
  products: [],
  sessions: [],
  sales: [],
  payments: [],
  expenses: [],
  logs: [],
  deletedHistory: [],
  membershipPlans: [
    { id: "plan-silver", name: "Silver", amount: 3000, durationDays: 30, notes: null },
    { id: "plan-gold", name: "Gold", amount: 8000, durationDays: 90, notes: "Lockers included" },
    { id: "plan-platinum", name: "Platinum", amount: 15000, durationDays: 365, notes: "Priority tables" },
  ],
  checkIns: [],
};

const db = getFirestore();
const current = (await db.doc("club/store").get()).data() || {};
const backupId = new Date().toISOString().replace(/[:.]/g, "-");
await db.collection("club_backups").doc(`manual-reset_${backupId}`).set({
  savedAt: now,
  reason: "manual-reset-script",
  counts: {
    payments: current.payments?.length ?? 0,
    sessions: current.sessions?.length ?? 0,
    products: current.products?.length ?? 0,
    customers: current.customers?.length ?? 0,
  },
  store: current,
});
await db.doc("club/store").set(empty);
const snap = await db.doc("club/store").get();
const d = snap.data();
console.log("OWNER_READY (backup saved first)");
console.log({
  users: d.users?.map((u) => ({ email: u.email, role: u.role })),
  tables: d.tables?.length ?? 0,
  customers: d.customers?.length ?? 0,
  sessions: d.sessions?.length ?? 0,
});
process.exit(0);
