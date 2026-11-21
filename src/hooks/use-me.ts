"use client";

import { useEffect, useState } from "react";

export type Me = { id: string; name: string; email: string; role: "ADMIN" | "STAFF" };

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/me");
        if (!res.ok) {
          if (alive) setMe(null);
          return;
        }
        const data = await res.json();
        if (alive) setMe(data.user ?? null);
      } catch {
        if (alive) setMe(null);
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
