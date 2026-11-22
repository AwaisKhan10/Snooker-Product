"use client";

import { useEffect } from "react";

/** Re-run a loader when offline data syncs or Wi‑Fi returns. */
export function usePslSync(reload: () => void) {
  useEffect(() => {
    const run = () => reload();
    window.addEventListener("psl-sync", run);
    window.addEventListener("online", run);
    return () => {
      window.removeEventListener("psl-sync", run);
      window.removeEventListener("online", run);
    };
  }, [reload]);
}
