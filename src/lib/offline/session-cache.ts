"use client";

import type { DemoUser } from "@/lib/demo-store";
import { OFFLINE_USER_KEY } from "@/lib/offline/keys";

export function cacheOfflineUser(user: DemoUser | null) {
  if (typeof window === "undefined") return;
  try {
    if (!user) {
      localStorage.removeItem(OFFLINE_USER_KEY);
      return;
    }
    localStorage.setItem(OFFLINE_USER_KEY, JSON.stringify(user));
  } catch {
    /* ignore quota */
  }
}

export function readOfflineUser(): DemoUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(OFFLINE_USER_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as DemoUser;
    if (!u?.id || !u?.email) return null;
    return {
      id: String(u.id),
      name: String(u.name || ""),
      email: String(u.email),
      role: u.role === "ADMIN" ? "ADMIN" : "STAFF",
    };
  } catch {
    return null;
  }
}
