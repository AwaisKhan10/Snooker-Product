"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { hasLocalClubCache, snapshotDemoStore } from "@/lib/demo-store";
import { isBrowserOnline, subscribeOnline } from "@/lib/offline/status";
import { isOfflineDirty, reconcileClubSync } from "@/lib/offline/sync";

type OfflineCtx = {
  online: boolean;
  dirty: boolean;
  syncing: boolean;
  lastSync: "idle" | "synced" | "error";
  syncNow: () => Promise<void>;
};

const Ctx = createContext<OfflineCtx>({
  online: true,
  dirty: false,
  syncing: false,
  lastSync: "idle",
  syncNow: async () => undefined,
});

export function useOffline() {
  return useContext(Ctx);
}

function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  // Register in production and local preview; skip noisy HMR in pure `next dev` if needed
  void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<"idle" | "synced" | "error">("idle");

  const refreshDirty = useCallback(() => {
    setDirty(isOfflineDirty());
  }, []);

  const syncNow = useCallback(async () => {
    if (!isBrowserOnline()) return;
    setSyncing(true);
    try {
      const result = await reconcileClubSync();
      setLastSync(result === "error" ? "error" : result === "synced" ? "synced" : "idle");
      refreshDirty();
      // Let open pages refresh their lists
      if (result === "synced") {
        window.dispatchEvent(new CustomEvent("psl-sync"));
      }
    } finally {
      setSyncing(false);
    }
  }, [refreshDirty]);

  useEffect(() => {
    setOnline(isBrowserOnline());
    refreshDirty();
    registerServiceWorker();

    // Warm local club DB immediately so floor ops work with zero network
    if (hasLocalClubCache()) {
      try {
        snapshotDemoStore();
      } catch {
        /* ignore */
      }
    }

    let lastSyncAt = 0;
    const syncThrottled = () => {
      const now = Date.now();
      // Avoid sync storms on tab focus / multi-mount (was driving /api/club spam)
      if (now - lastSyncAt < 30_000) return;
      lastSyncAt = now;
      void syncNow();
    };

    const unsub = subscribeOnline((next) => {
      setOnline(next);
      if (next) syncThrottled();
    });

    // Initial mirror so the first offline minute already has data
    if (isBrowserOnline()) syncThrottled();

    const onVis = () => {
      if (document.visibilityState === "visible" && isBrowserOnline()) syncThrottled();
    };
    document.addEventListener("visibilitychange", onVis);

    const dirtyPoll = window.setInterval(refreshDirty, 15_000);

    return () => {
      unsub();
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(dirtyPoll);
    };
  }, [refreshDirty, syncNow]);

  const value = useMemo(
    () => ({ online, dirty, syncing, lastSync, syncNow }),
    [online, dirty, syncing, lastSync, syncNow],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
