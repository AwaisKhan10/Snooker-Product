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
      id: "usr-admin",
      name: "Club Owner",
      email: "admin@snooker.club",
      role: "ADMIN",
      active: true,
      password: "admin123",
      createdAt: now,
    },
    {
      id: "usr-staff",
      name: "Staff",
      email: "staff@snooker.club",
      role: "STAFF",
      active: true,
      password: "staff123",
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
};

const db = getFirestore();
await db.doc("club/store").set(empty);
const snap = await db.doc("club/store").get();
const d = snap.data();
console.log("RESET_OK");
console.log({
  customers: d.customers?.length ?? 0,
  sessions: d.sessions?.length ?? 0,
  payments: d.payments?.length ?? 0,
  products: d.products?.length ?? 0,
  expenses: d.expenses?.length ?? 0,
  logs: d.logs?.length ?? 0,
  tables: d.tables?.length ?? 0,
  users: d.users?.map((u) => u.email),
});
process.exit(0);
