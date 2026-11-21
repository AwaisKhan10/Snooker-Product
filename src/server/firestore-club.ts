import { adminDb } from "@/lib/firebase-admin";
import {
  handleDemoRequest,
  hydrateDemoStore,
  snapshotDemoStore,
  setDemoRequestUser,
  type DemoUser,
} from "@/lib/demo-store";

const DOC = "club/store";

type ClubStore = ReturnType<typeof snapshotDemoStore>;

function freshClub(): ClubStore {
  hydrateDemoStore(null);
  const store = snapshotDemoStore();
  store.settings.clubName = "Peshawar Snooker Lounge";
  store.settings.address = "Peshawar";
  store.sessions = [];
  store.sales = [];
  store.payments = [];
  store.expenses = [];
  store.logs = [];
  store.customers = [];
  for (const table of store.tables) table.status = "AVAILABLE";
  for (const u of store.users) {
    if (!u.password) u.password = u.role === "ADMIN" ? "admin123" : "staff123";
  }
  return store;
}

let writeChain: Promise<void> = Promise.resolve();

async function loadStore(): Promise<ClubStore> {
  const snap = await adminDb().doc(DOC).get();
  if (!snap.exists) {
    const seeded = freshClub();
    await adminDb().doc(DOC).set(JSON.parse(JSON.stringify(seeded)));
    return seeded;
  }
  return snap.data() as ClubStore;
}

async function saveStore(store: ClubStore) {
  await adminDb().doc(DOC).set(JSON.parse(JSON.stringify(store)));
}

/** Serialize Firestore reads/writes so concurrent requests don't clobber data. */
export async function runClubRequest(
  url: string,
  init: RequestInit | undefined,
  user: DemoUser | null,
) {
  const run = writeChain.then(async () => {
    const store = await loadStore();
    hydrateDemoStore(store);
    setDemoRequestUser(user);
    const result = handleDemoRequest(url, init);
    if (result.ok) {
      await saveStore(snapshotDemoStore());
    }
    setDemoRequestUser(null);
    return result;
  });
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function findUserByEmail(email: string) {
  const store = await loadStore();
  return store.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim()) ?? null;
}

export async function pingFirestore() {
  const db = adminDb();
  await db.doc("club/_ping").set({ ok: true, at: new Date().toISOString() });
  return { projectId: process.env.FIREBASE_PROJECT_ID, ok: true as const };
}
