"use client";

import { useEffect, useRef } from "react";

type LivePollOptions = {
  /** How often to hit the server while enabled (default 60s). */
  intervalMs?: number;
  /** When false, interval polling stops (saves Vercel usage). */
  enabled?: boolean;
  /** Fetch once when the hook mounts. */
  runOnMount?: boolean;
  /** One refresh when the tab becomes visible again. */
  refreshOnVisible?: boolean;
};

/**
 * Smart live refresh: timers stay local; server is hit rarely.
 * - Interval only while `enabled` (e.g. games in play)
 * - Optional one-shot on tab focus
 * - Pauses completely in background tabs
 */
export function useLivePoll(
  fn: () => void | Promise<void>,
  options: LivePollOptions | number = {},
) {
  const opts: LivePollOptions = typeof options === "number" ? { intervalMs: options } : options;
  const intervalMs = opts.intervalMs ?? 60_000;
  const enabled = opts.enabled ?? true;
  const runOnMount = opts.runOnMount ?? false;
  const refreshOnVisible = opts.refreshOnVisible ?? true;

  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void fnRef.current();
    };

    const start = () => {
      if (!enabled || timer) return;
      timer = setInterval(tick, intervalMs);
    };

    const stop = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };

    const onVis = () => {
      if (document.visibilityState === "hidden") {
        stop();
        return;
      }
      if (refreshOnVisible) tick();
      if (enabled) start();
    };

    if (runOnMount) tick();
    if (enabled && (typeof document === "undefined" || document.visibilityState === "visible")) {
      start();
    }
    document.addEventListener("visibilitychange", onVis);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [intervalMs, enabled, runOnMount, refreshOnVisible]);
}
