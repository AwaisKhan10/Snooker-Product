"use client";

import { useEffect, useState } from "react";
import { readDemoUser, type DemoUser } from "@/lib/demo-store";

export type Me = DemoUser;

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setMe(readDemoUser());
    setLoading(false);
  }, []);

  return { me, loading, isAdmin: me?.role === "ADMIN" };
}
