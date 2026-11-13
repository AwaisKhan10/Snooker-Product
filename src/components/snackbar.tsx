"use client";

import { useEffect } from "react";
import { Check } from "lucide-react";

export type SnackbarState = { message: string; id: number } | null;

export function Snackbar({
  snack,
  onClose,
  durationMs = 2200,
}: {
  snack: SnackbarState;
  onClose: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    if (!snack) return;
    const t = setTimeout(onClose, durationMs);
    return () => clearTimeout(t);
  }, [snack, durationMs, onClose]);

  if (!snack) return null;

  return (
    <div className="snackbar" role="status" aria-live="polite" onClick={(e) => e.stopPropagation()}>
      <span className="snackbar-icon" aria-hidden>
        <Check size={16} strokeWidth={2.5} />
      </span>
      <span>{snack.message}</span>
    </div>
  );
}
