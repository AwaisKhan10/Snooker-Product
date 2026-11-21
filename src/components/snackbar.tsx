"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";

export type SnackbarState = { message: string; id: number } | null;

export function Snackbar({
  snack,
  onClose,
  durationMs = 3000,
}: {
  snack: SnackbarState;
  onClose: () => void;
  durationMs?: number;
}) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!snack) return;
    setLeaving(false);
    const outAt = Math.max(0, durationMs - 280);
    const leaveTimer = setTimeout(() => setLeaving(true), outAt);
    const hideTimer = setTimeout(onClose, durationMs);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(hideTimer);
    };
  }, [snack, durationMs, onClose]);

  if (!snack) return null;

  return (
    <div
      className={`snackbar${leaving ? " snackbar-out" : ""}`}
      role="status"
      aria-live="polite"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="snackbar-icon" aria-hidden>
        <Check size={16} strokeWidth={2.5} />
      </span>
      <span>{snack.message}</span>
    </div>
  );
}
