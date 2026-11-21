"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/i18n/provider";

export function FormDialog({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal form-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <h3 className="text-xl font-bold pe-2">{title}</h3>
          <button type="button" className="btn btn-ghost !min-h-9 !px-2" aria-label={t.common.close} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="grid gap-3">{children}</div>
        {footer ? <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  );
}
