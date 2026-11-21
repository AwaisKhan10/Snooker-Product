import { readFileSync } from "fs";
import { resolve } from "path";

// Load .env.local manually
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

// Seed via dynamic import of compiled logic is hard; seed document directly if missing
const ref = db.doc("club/store");
const snap = await ref.get();
if (!snap.exists) {
  console.log("Seeding club/store...");
  // Minimal seed — full seed happens on first Next.js login/request
  await ref.set({
    settings: {
      clubName: "Peshawar Snooker Lounge",
      address: "Peshawar",
      phone: "",
      currency: "Rs.",
      defaultHourlyRate: 500,
      taxPercent: 0,
      billingMethod: "PER_MINUTE",
      receiptFooter: "Thank you",
    },
    users: [
      {
        id: "usr-admin",
        name: "Club Owner",
        email: "admin@snooker.club",
        role: "ADMIN",
        active: true,
        password: "admin123",
        createdAt: new Date().toISOString(),
      },
      {
        id: "usr-staff",
        name: "Ahmed Cashier",
        email: "staff@snooker.club",
        role: "STAFF",
        active: true,
        password: "staff123",
        createdAt: new Date().toISOString(),
      },
    ],
    customers: [],
    tables: [1, 2, 3, 4].map((n) => ({
      id: `tbl-${n}`,
      name: `Table ${n}`,
      type: "Standard",
      hourlyRate: n === 1 ? 600 : 500,
      status: "AVAILABLE",
      notes: null,
      sortOrder: n,
    })),
    products: [
      { id: "prd-1", name: "Pepsi", price: 80, category: "Drinks", stock: 50 },
      { id: "prd-2", name: "Lays", price: 60, category: "Snacks", stock: 40 },
      { id: "prd-3", name: "Water", price: 40, category: "Drinks", stock: 60 },
    ],
    sessions: [],
    sales: [],
    payments: [],
    expenses: [],
    logs: [],
  });
}

const userSnap = await ref.get();
const users = userSnap.data()?.users || [];
console.log("FIRESTORE_OK project=", process.env.FIREBASE_PROJECT_ID);
console.log(
  "users=",
  users.map((u) => ({ email: u.email, role: u.role, active: u.active })),
);
console.log("tables=", (userSnap.data()?.tables || []).length);
process.exit(0);
