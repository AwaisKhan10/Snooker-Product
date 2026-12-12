"use client";

import { localClubApi } from "@/lib/offline/local-api";
import { isBrowserOnline } from "@/lib/offline/status";
import { isOfflineDirty, pullClubSync, pushClubSync } from "@/lib/offline/sync";

const NETWORK_TIMEOUT_MS = 4500;

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (err instanceof Error) {
    const m = err.message.toLowerCase();
    return (
      m.includes("failed to fetch") ||
      m.includes("network") ||
      m.includes("offline") ||
      m.includes("load failed") ||
      m.includes("aborted") ||
      m.includes("timeout")
    );
  }
  return false;
}

async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), NETWORK_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Club API: online → Firestore; if Wi‑Fi drops / times out, same actions run
 * on the local cache and sync automatically when the connection returns.
 */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || "GET").toUpperCase();
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;

  if (!isBrowserOnline()) {
    return localClubApi<T>(url, init);
  }

  try {
    // Push offline floor work first (server merges — never wipes)
    if (isOfflineDirty()) {
      await pushClubSync().catch(() => undefined);
    }

    const res = await fetchWithTimeout("/api/club", {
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
    // Dead Wi‑Fi / timeout / DNS — keep the floor running from local cache
    if (isNetworkFailure(err) || !isBrowserOnline()) {
      return localClubApi<T>(url, init);
    }
    throw err;
  }
}
