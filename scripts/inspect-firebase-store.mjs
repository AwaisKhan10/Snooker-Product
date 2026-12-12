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
const snap = await db.doc("club/store").get();
if (!snap.exists) {
  console.log(JSON.stringify({ exists: false }));
  process.exit(0);
}
const d = snap.data();
const dayKey = (iso) => {
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return "invalid";
  }
};

function countByDay(items, field) {
  const map = new Map();
  for (const item of items || []) {
    const key = dayKey(item[field]);
    map.set(key, (map.get(key) || 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

function amountByDay(payments) {
  const map = new Map();
  for (const p of payments || []) {
    const key = dayKey(p.createdAt);
    map.set(key, (map.get(key) || 0) + Number(p.amount || 0));
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

const payments = d.payments || [];
const sessions = d.sessions || [];
const sales = d.sales || [];
const expenses = d.expenses || [];
const deleted = d.deletedHistory || [];

console.log(
  JSON.stringify(
    {
      exists: true,
      counts: {
        users: d.users?.length ?? 0,
        tables: d.tables?.length ?? 0,
        customers: d.customers?.length ?? 0,
        products: d.products?.length ?? 0,
        sessions: sessions.length,
        payments: payments.length,
        sales: sales.length,
        expenses: expenses.length,
        logs: d.logs?.length ?? 0,
        deletedHistory: deleted.length,
      },
      paymentDays: amountByDay(payments).slice(0, 14),
      sessionDays: countByDay(sessions, "startTime").slice(0, 14),
      expenseDays: countByDay(expenses, "date").slice(0, 14),
      deletedKinds: deleted.reduce((acc, r) => {
        acc[r.kind] = (acc[r.kind] || 0) + 1;
        return acc;
      }, {}),
      oldestPayment: payments.map((p) => p.createdAt).sort()[0] || null,
      newestPayment: payments.map((p) => p.createdAt).sort().at(-1) || null,
      oldestSession: sessions.map((s) => s.startTime).sort()[0] || null,
      newestSession: sessions.map((s) => s.startTime).sort().at(-1) || null,
    },
    null,
    2,
  ),
);
process.exit(0);
