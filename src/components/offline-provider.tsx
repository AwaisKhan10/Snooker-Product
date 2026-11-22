"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

    const unsub = subscribeOnline((next) => {
      setOnline(next);
      if (next) void syncNow();
    });

    // Initial mirror so the first offline minute already has data
    if (isBrowserOnline()) void syncNow();

    const onVis = () => {
      if (document.visibilityState === "visible" && isBrowserOnline()) void syncNow();
    };
    document.addEventListener("visibilitychange", onVis);

    const dirtyPoll = window.setInterval(refreshDirty, 4000);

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
