"use client";

import {
  hasLocalClubCache,
  hydrateDemoStore,
  snapshotDemoStore,
  type DemoUser,
} from "@/lib/demo-store";
import { OFFLINE_DIRTY_KEY, OFFLINE_SYNCED_AT_KEY } from "@/lib/offline/keys";
import { isBrowserOnline } from "@/lib/offline/status";

type SyncPull = {
  store: ReturnType<typeof snapshotDemoStore>;
  updatedAt: string;
  weight?: number;
};

const REMOTE_WEIGHT_KEY = "sc_remote_weight";
const PULL_DEBOUNCE_MS = 2_500;

let pullDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let pullInFlight: Promise<boolean> | null = null;

/** Coalesce post-write full pulls into one /api/sync GET per burst. */
export function schedulePullClubSync() {
  if (typeof window === "undefined") return;
  if (pullDebounceTimer) clearTimeout(pullDebounceTimer);
  pullDebounceTimer = setTimeout(() => {
    pullDebounceTimer = null;
    if (!pullInFlight) {
      pullInFlight = pullClubSync().finally(() => {
        pullInFlight = null;
      });
    }
  }, PULL_DEBOUNCE_MS);
}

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

function rememberRemoteWeight(weight: number) {
  try {
    if (Number.isFinite(weight) && weight >= 0) {
      localStorage.setItem(REMOTE_WEIGHT_KEY, String(Math.floor(weight)));
    }
  } catch {
    /* ignore */
  }
}

function localHistoryWeight(store: ReturnType<typeof snapshotDemoStore>) {
  return (
    (store.payments?.length ?? 0) +
    (store.sessions?.length ?? 0) +
    (store.products?.length ?? 0) +
    (store.customers?.length ?? 0) +
    (store.sales?.length ?? 0) +
    (store.expenses?.length ?? 0)
  );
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
  rememberRemoteWeight(data.weight ?? localHistoryWeight(data.store));
  try {
    localStorage.setItem(OFFLINE_SYNCED_AT_KEY, data.updatedAt || new Date().toISOString());
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * Upload local club DB to Firestore.
 * Server ALWAYS merges with Firebase (never replaces) — safe for production.
 */
export async function pushClubSync(): Promise<boolean> {
  if (!isBrowserOnline()) return false;
  if (!hasLocalClubCache()) return false;
  const store = snapshotDemoStore();
  const result = await clubFetch<{ weight?: number }>("/api/sync", "PUT", { store });
  clearOfflineDirty();
  if (typeof result.weight === "number") rememberRemoteWeight(result.weight);
  else rememberRemoteWeight(localHistoryWeight(store));
  try {
    localStorage.setItem(OFFLINE_SYNCED_AT_KEY, new Date().toISOString());
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * When Wi‑Fi returns: push local offline changes (server merges — never wipes),
 * then refresh from server so this browser has full history.
 */
export async function reconcileClubSync(): Promise<"synced" | "skipped" | "error"> {
  if (!isBrowserOnline()) return "skipped";
  try {
    if (!hasLocalClubCache()) {
      await pullClubSync();
      clearOfflineDirty();
      return "synced";
    }
    if (isOfflineDirty()) {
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
