import { adminDb } from "@/lib/firebase-admin";
import {
  handleDemoRequest,
  hydrateDemoStore,
  resetDemoStoreMemory,
  snapshotDemoStore,
  setDemoRequestUser,
  type DemoUser,
} from "@/lib/demo-store";
import {
  historyWeight,
  looksLikeStoreWipe,
  mergeClubStores,
  type ClubStore,
} from "@/lib/club-store-merge";
import { clubDayKey } from "@/lib/dates";

const DOC = "club/store";
const BACKUP_COL = "club_backups";
const DAILY_BACKUP_COL = "club_daily_backups";
const MAX_BACKUPS = 30;
const MAX_DAILY_BACKUPS = 60;

function freshClub(): ClubStore {
  hydrateDemoStore(null);
  return snapshotDemoStore();
}

function stripMeta(store: ClubStore): ClubStore {
  const clone = structuredClone(store) as ClubStore & { _meta?: unknown };
  delete clone._meta;
  return clone;
}

function withMeta(store: ClubStore, reason: string) {
  return {
    ...structuredClone(stripMeta(store)),
    _meta: {
      updatedAt: new Date().toISOString(),
      reason,
      weight: historyWeight(store),
    },
  };
}

async function loadStore(): Promise<ClubStore> {
  const snap = await adminDb().doc(DOC).get();
  if (!snap.exists) {
    const seeded = freshClub();
    await adminDb().doc(DOC).set(withMeta(seeded, "seed"));
    return seeded;
  }
  return stripMeta(snap.data() as ClubStore);
}

async function writeBackup(store: ClubStore, reason: string) {
  try {
    const id = `${new Date().toISOString().replace(/[:.]/g, "-")}_${reason.replace(/[^a-z0-9_-]/gi, "").slice(0, 40)}`;
    await adminDb().collection(BACKUP_COL).doc(id).set({
      savedAt: new Date().toISOString(),
      reason,
      counts: {
        payments: store.payments?.length ?? 0,
        sessions: store.sessions?.length ?? 0,
        products: store.products?.length ?? 0,
        customers: store.customers?.length ?? 0,
        sales: store.sales?.length ?? 0,
        expenses: store.expenses?.length ?? 0,
        weight: historyWeight(store),
      },
      store: structuredClone(stripMeta(store)),
    });
    const old = await adminDb()
      .collection(BACKUP_COL)
      .orderBy("savedAt", "desc")
      .offset(MAX_BACKUPS)
      .limit(30)
      .get();
    await Promise.all(old.docs.map((d) => d.ref.delete()));
  } catch {
    /* backup must never block club ops */
  }
}

/** One durable snapshot per Pakistan club day (recoverable for weeks). */
async function ensureDailyBackup(store: ClubStore) {
  try {
    const day = clubDayKey(new Date());
    const ref = adminDb().collection(DAILY_BACKUP_COL).doc(day);
    const existing = await ref.get();
    const weight = historyWeight(store);
    if (existing.exists) {
      const prev = Number(existing.data()?.counts?.weight ?? 0);
      // Upgrade same-day backup if we now have more history
      if (weight <= prev) return;
    }
    await ref.set({
      savedAt: new Date().toISOString(),
      day,
      counts: {
        payments: store.payments?.length ?? 0,
        sessions: store.sessions?.length ?? 0,
        products: store.products?.length ?? 0,
        customers: store.customers?.length ?? 0,
        sales: store.sales?.length ?? 0,
        expenses: store.expenses?.length ?? 0,
        weight,
      },
      store: structuredClone(stripMeta(store)),
    });
    const old = await adminDb()
      .collection(DAILY_BACKUP_COL)
      .orderBy("day", "desc")
      .offset(MAX_DAILY_BACKUPS)
      .limit(20)
      .get();
    await Promise.all(old.docs.map((d) => d.ref.delete()));
  } catch {
    /* ignore */
  }
}

/**
 * Persist store safely:
 * - refuse wipe-shaped payloads (merge instead)
 * - backup before shrink / sync
 * - keep daily durable copy
 */
async function saveStore(store: ClubStore, reason = "save") {
  const payload = stripMeta(store);
  const current = await loadStore().catch(() => null);

  if (current && looksLikeStoreWipe(current, payload)) {
    const protectedStore = mergeClubStores(current, payload);
    await writeBackup(current, `blocked-wipe:${reason}`);
    await adminDb().doc(DOC).set(withMeta(protectedStore, `merge-guard:${reason}`));
    await ensureDailyBackup(protectedStore);
    return protectedStore;
  }

  if (current && historyWeight(payload) < historyWeight(current)) {
    await writeBackup(current, `before-shrink:${reason}`);
  } else if (reason.startsWith("sync") || reason.includes("fallback")) {
    await writeBackup(current ?? payload, `before:${reason}`);
  }

  await adminDb().doc(DOC).set(withMeta(payload, reason));
  await ensureDailyBackup(payload);
  return payload;
}

/** Guard a candidate write against accidental history loss inside transactions. */
function guardWrite(previous: ClubStore, next: ClubStore, reason: string): ClubStore {
  if (looksLikeStoreWipe(previous, next)) {
    return mergeClubStores(previous, next);
  }
  // Small accidental drops (e.g. lost array) — still merge to be safe
  const prevW = historyWeight(previous);
  const nextW = historyWeight(next);
  if (prevW >= 10 && nextW + 3 < prevW && !reason.includes("DELETE") && !reason.includes("delete")) {
    return mergeClubStores(previous, next);
  }
  return next;
}

/** Wipe transactional data and reset to empty club (keeps login users + tables). */
export async function resetClubToEmpty() {
  const empty = freshClub();
  const current = await loadStore().catch(() => empty);
  await writeBackup(current, "manual-reset");
  await adminDb().doc(DOC).set(withMeta(empty, "manual-reset"));
  return empty;
}

/**
 * Serialize Firestore read/modify/write in a transaction so concurrent
 * Vercel instances cannot clobber each other.
 */
export async function runClubRequest(
  url: string,
  init: RequestInit | undefined,
  user: DemoUser | null,
) {
  const method = (init?.method || "GET").toUpperCase();
  const path = new URL(url, "http://club.local").pathname;
  const ref = adminDb().doc(DOC);

  // Full-store sync for offline ↔ online (client mirrors Firestore locally)
  if (path === "/api/sync" && method === "GET") {
    const store = await loadStore();
    return {
      ok: true as const,
      data: { store, updatedAt: new Date().toISOString(), weight: historyWeight(store) },
    };
  }
  if (path === "/api/sync" && method === "PUT") {
    try {
      const body = init?.body ? (JSON.parse(String(init.body)) as { store?: ClubStore }) : {};
      if (!body.store || typeof body.store !== "object") {
        return { ok: false as const, error: "Missing store payload" };
      }
      const remote = await loadStore();
      await writeBackup(remote, "before-sync-put");
      // Always merge — never replace Firebase with a browser cache
      const merged = mergeClubStores(remote, body.store);
      const saved = await saveStore(merged, "sync-put");
      hydrateDemoStore(saved);
      return {
        ok: true as const,
        data: {
          ok: true,
          updatedAt: new Date().toISOString(),
          merged: true,
          weight: historyWeight(saved),
        },
      };
    } finally {
      resetDemoStoreMemory();
    }
  }

  // Read-only club APIs: single Firestore get (no transaction retry loop).
  if (method === "GET" || method === "HEAD") {
    try {
      const store = await loadStore();
      hydrateDemoStore(store);
      setDemoRequestUser(user);
      return handleDemoRequest(url, init);
    } finally {
      setDemoRequestUser(null);
      resetDemoStoreMemory();
    }
  }

  // Transactional mutate path
  try {
    const result = await adminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      let store: ClubStore;
      if (!snap.exists) {
        store = freshClub();
      } else {
        store = stripMeta(snap.data() as ClubStore);
      }
      hydrateDemoStore(store);
      setDemoRequestUser(user);
      const outcome = handleDemoRequest(url, init);
      setDemoRequestUser(null);
      if (!outcome.ok) return outcome;
      const rawNext = stripMeta(snapshotDemoStore());
      const next = guardWrite(store, rawNext, `${method} ${path}`);
      tx.set(ref, withMeta(next, `${method} ${path}`));
      return outcome;
    });
    void loadStore().then((s) => ensureDailyBackup(s)).catch(() => undefined);
    return result;
  } catch {
    setDemoRequestUser(null);
    // Fallback if transaction fails (e.g. size) — still merge-safe
    try {
      const store = await loadStore();
      hydrateDemoStore(store);
      setDemoRequestUser(user);
      const outcome = handleDemoRequest(url, init);
      setDemoRequestUser(null);
      if (!outcome.ok) return outcome;
      const next = guardWrite(store, snapshotDemoStore(), `fallback:${method} ${path}`);
      await saveStore(next, `fallback:${method} ${path}`);
      return outcome;
    } finally {
      resetDemoStoreMemory();
    }
  } finally {
    resetDemoStoreMemory();
  }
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
