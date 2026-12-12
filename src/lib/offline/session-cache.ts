"use client";

import type { DemoUser } from "@/lib/demo-store";
import { OFFLINE_AUTH_COOKIE, OFFLINE_USER_KEY } from "@/lib/offline/keys";

function setOfflineAuthCookie(on: boolean) {
  if (typeof document === "undefined") return;
  if (on) {
    document.cookie = `${OFFLINE_AUTH_COOKIE}=1; Path=/; Max-Age=${60 * 60 * 24 * 14}; SameSite=Lax`;
  } else {
    document.cookie = `${OFFLINE_AUTH_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  }
}

export function cacheOfflineUser(user: DemoUser | null) {
  if (typeof window === "undefined") return;
  try {
    if (!user) {
      localStorage.removeItem(OFFLINE_USER_KEY);
      setOfflineAuthCookie(false);
      return;
    }
    localStorage.setItem(OFFLINE_USER_KEY, JSON.stringify(user));
    setOfflineAuthCookie(true);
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
