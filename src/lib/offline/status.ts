"use client";

export function isBrowserOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

export type OfflineListener = (online: boolean) => void;

export function subscribeOnline(listener: OfflineListener): () => void {
  if (typeof window === "undefined") return () => undefined;
  const on = () => listener(true);
  const off = () => listener(false);
  window.addEventListener("online", on);
  window.addEventListener("offline", off);
  return () => {
    window.removeEventListener("online", on);
    window.removeEventListener("offline", off);
  };
}
