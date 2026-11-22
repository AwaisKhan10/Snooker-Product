"use client";

import { CloudOff, RefreshCw, Wifi } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { useOffline } from "@/components/offline-provider";

export function OfflineBanner() {
  const { t } = useI18n();
  const { online, dirty, syncing, syncNow } = useOffline();

  if (online && !dirty && !syncing) return null;

  return (
    <div
      className="no-print flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
      style={{
        background: online ? "color-mix(in oklab, #d4af37 22%, var(--bg))" : "#1a1408",
        color: online ? "var(--fg)" : "#f6f1e6",
        borderBottom: "1px solid var(--line)",
      }}
      role="status"
    >
      <div className="flex min-w-0 items-center gap-2">
        {online ? <Wifi size={16} className="shrink-0" /> : <CloudOff size={16} className="shrink-0" />}
        <span className="truncate">
          {!online
            ? t.common.offlineMode
            : syncing
              ? t.common.syncing
              : dirty
                ? t.common.offlinePendingSync
                : t.common.online}
        </span>
      </div>
      {online && dirty ? (
        <button
          type="button"
          className="btn btn-ghost !min-h-8 !px-2 text-xs"
          disabled={syncing}
          onClick={() => void syncNow()}
        >
          <RefreshCw size={14} className={syncing ? "animate-spin" : ""} />
          {t.common.syncNow}
        </button>
      ) : null}
    </div>
  );
}
