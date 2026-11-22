"use client";

import {
  hasLocalClubCache,
  hydrateDemoStore,
  snapshotDemoStore,
  type DemoUser,
} from "@/lib/demo-store";
import { OFFLINE_DIRTY_KEY, OFFLINE_SYNCED_AT_KEY } from "@/lib/offline/keys";
import { isBrowserOnline } from "@/lib/offline/status";

type SyncPull = { store: ReturnType<typeof snapshotDemoStore>; updatedAt: string };

function markDirty(dirty: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (dirty) localStorage.setItem(OFFLINE_DIRTY_KEY, "1");
    else localStorage.removeItem(OFFLINE_DIRTY_KEY);
  } catch {
    /* ignore */
  }
}

export function isOfflineDirty(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(OFFLINE_DIRTY_KEY) === "1";
  } catch {
    return false;
  }
}

export function setOfflineDirty() {
  markDirty(true);
}

export function clearOfflineDirty() {
  markDirty(false);
}

async function clubFetch<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch("/api/club", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, method, body }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "Sync failed");
  }
  return data as T;
}

/** Download Firestore club DB into this browser. */
export async function pullClubSync(): Promise<boolean> {
  if (!isBrowserOnline()) return false;
  const data = await clubFetch<SyncPull>("/api/sync", "GET");
  if (!data?.store) return false;
  hydrateDemoStore(data.store);
  try {
    localStorage.setItem(OFFLINE_SYNCED_AT_KEY, data.updatedAt || new Date().toISOString());
  } catch {
    /* ignore */
  }
  return true;
}

/** Upload local club DB to Firestore (keeps offline work). */
export async function pushClubSync(): Promise<boolean> {
  if (!isBrowserOnline()) return false;
  if (!hasLocalClubCache()) return false;
  const store = snapshotDemoStore();
  await clubFetch("/api/sync", "PUT", { store });
  clearOfflineDirty();
  try {
    localStorage.setItem(OFFLINE_SYNCED_AT_KEY, new Date().toISOString());
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * When Wi‑Fi returns: push local offline changes first, then refresh from server.
 * Offline edits win so floor bills are never lost.
 */
export async function reconcileClubSync(): Promise<"synced" | "skipped" | "error"> {
  if (!isBrowserOnline()) return "skipped";
  try {
    if (isOfflineDirty() && hasLocalClubCache()) {
      await pushClubSync();
    }
    await pullClubSync();
    clearOfflineDirty();
    return "synced";
  } catch {
    return "error";
  }
}

export type { DemoUser };
