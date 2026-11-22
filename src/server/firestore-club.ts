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
  return snapshotDemoStore();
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

/** Wipe transactional data and reset to empty club (keeps login users + tables). */
export async function resetClubToEmpty() {
  const empty = freshClub();
  await saveStore(empty);
  return empty;
}

/** Serialize Firestore reads/writes so concurrent requests don't clobber data. */
export async function runClubRequest(
  url: string,
  init: RequestInit | undefined,
  user: DemoUser | null,
) {
  const run = writeChain.then(async () => {
    const method = (init?.method || "GET").toUpperCase();
    const path = new URL(url, "http://club.local").pathname;

    // Full-store sync for offline ↔ online (client mirrors Firestore locally)
    if (path === "/api/sync" && method === "GET") {
      const store = await loadStore();
      return {
        ok: true as const,
        data: { store, updatedAt: new Date().toISOString() },
      };
    }
    if (path === "/api/sync" && method === "PUT") {
      const body = init?.body ? (JSON.parse(String(init.body)) as { store?: ClubStore }) : {};
      if (!body.store || typeof body.store !== "object") {
        return { ok: false as const, error: "Missing store payload" };
      }
      await saveStore(body.store);
      hydrateDemoStore(body.store);
      return {
        ok: true as const,
        data: { ok: true, updatedAt: new Date().toISOString() },
      };
    }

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
