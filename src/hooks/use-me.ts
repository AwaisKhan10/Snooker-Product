"use client";

import { useEffect, useState } from "react";
import { cacheOfflineUser, readOfflineUser } from "@/lib/offline/session-cache";
import { isBrowserOnline } from "@/lib/offline/status";

export type Me = { id: string; name: string; email: string; role: "ADMIN" | "STAFF" };

export function useMe() {
  const [me, setMe] = useState<Me | null>(() => readOfflineUser());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!isBrowserOnline()) {
          const cached = readOfflineUser();
          if (alive) setMe(cached);
          return;
        }
        const res = await fetch("/api/auth/me");
        if (!res.ok) {
          // Keep cached identity if Wi‑Fi blips mid-shift
          const cached = readOfflineUser();
          if (alive) setMe(cached);
          return;
        }
        const data = await res.json();
        const user = (data.user ?? null) as Me | null;
        cacheOfflineUser(user);
        if (alive) setMe(user);
      } catch {
        if (alive) setMe(readOfflineUser());
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return { me, loading, isAdmin: me?.role === "ADMIN" };
}
