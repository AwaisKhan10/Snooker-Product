"use client";

import {
  handleDemoRequest,
  hasLocalClubCache,
  setDemoRequestUser,
  snapshotDemoStore,
} from "@/lib/demo-store";
import { readOfflineUser } from "@/lib/offline/session-cache";
import { setOfflineDirty } from "@/lib/offline/sync";

export async function localClubApi<T>(url: string, init?: RequestInit): Promise<T> {
  if (!hasLocalClubCache()) {
    throw new Error("Offline — open the app once online to cache club data, then retry");
  }
  // Force-load localStorage club DB into memory before handling the request
  snapshotDemoStore();
  const user = readOfflineUser();
  if (!user) {
    throw new Error("Offline — sign in once (online or offline login), then you can work without Wi‑Fi");
  }
  setDemoRequestUser(user);
  try {
    const result = handleDemoRequest(url, init);
    if (!result.ok) {
      throw new Error(result.error || "Request failed");
    }
    const method = (init?.method || "GET").toUpperCase();
    if (method !== "GET") setOfflineDirty();
    return result.data as T;
  } finally {
    setDemoRequestUser(null);
  }
}
