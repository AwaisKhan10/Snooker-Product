"use client";

import { localClubApi } from "@/lib/offline/local-api";
import { isBrowserOnline } from "@/lib/offline/status";
import { isOfflineDirty, pullClubSync, pushClubSync } from "@/lib/offline/sync";

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    const m = err.message.toLowerCase();
    return (
      m.includes("failed to fetch") ||
      m.includes("network") ||
      m.includes("offline") ||
      m.includes("load failed")
    );
  }
  return false;
}

/**
 * Club API: online → Firestore; if Wi‑Fi drops, same actions run on the local cache
 * and sync automatically when the connection returns.
 */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || "GET").toUpperCase();
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;

  if (!isBrowserOnline()) {
    return localClubApi<T>(url, init);
  }

  try {
    // Never overwrite offline floor work — push local changes before talking to server
    if (isOfflineDirty()) {
      await pushClubSync().catch(() => undefined);
    }

    const res = await fetch("/api/club", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, method, body }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof data.error === "string" ? data.error : "Request failed");
    }
    // Keep browser mirror fresh after writes so offline mode has latest bills/timers
    if (method !== "GET") {
      void pullClubSync().catch(() => undefined);
    }
    return data as T;
  } catch (err) {
    if (isNetworkFailure(err) || !isBrowserOnline()) {
      return localClubApi<T>(url, init);
    }
    throw err;
  }
}
