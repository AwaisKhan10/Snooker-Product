"use client";

import { useEffect, useState } from "react";

export type Me = { id: string; name: string; email: string; role: "ADMIN" | "STAFF" };

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setMe(d.user))
      .finally(() => setLoading(false));
  }, []);

  return { me, loading, isAdmin: me?.role === "ADMIN" };
}
