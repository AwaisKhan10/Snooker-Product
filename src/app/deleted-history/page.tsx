"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";

type DeletedRecord = {
  id: string;
  kind: "BILL" | "PAYMENT_UNDO" | "PAYMENT_EDIT" | "EXPENSE" | "TABLE";
  title: string;
  summary: string;
  amount: number;
  deletedAt: string;
  restoredAt: string | null;
  deletedBy?: { name: string } | null;
};

export default function DeletedHistoryPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin, loading: meLoading } = useMe();
  const [records, setRecords] = useState<DeletedRecord[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ records: DeletedRecord[] }>("/api/deleted-history");
      setRecords(d.records ?? []);
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return records;
    return records.filter((r) =>
      [r.title, r.summary, r.kind, r.deletedBy?.name ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [records, q]);

  function kindLabel(kind: DeletedRecord["kind"]) {
    switch (kind) {
      case "BILL":
        return t.common.deletedKindBill;
      case "PAYMENT_UNDO":
        return t.common.deletedKindUndo;
      case "PAYMENT_EDIT":
        return t.common.deletedKindEdit;
      case "EXPENSE":
        return t.common.deletedKindExpense;
      case "TABLE":
        return t.common.deletedKindTable;
      default:
        return kind;
    }
  }

  if (!meLoading && !isAdmin) {
    return (
      <AppShell>
        <p>{t.common.ownerOnlyActions}</p>
      </AppShell>
    );
  }
  if ((meLoading || loading) && records.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="table" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">
          {t.nav.deletedHistory}
        </h1>
      </div>

      <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>
        {t.common.ownerOnlyActions}
      </p>

      <input
        className="input mb-4 max-w-md"
        placeholder={t.common.search}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>{t.table.customer}</th>
              <th>{t.expense.amount}</th>
              <th>Details</th>
              <th>By</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className={r.restoredAt ? "opacity-60" : undefined}>
                <td>{format(new Date(r.deletedAt), "dd MMM hh:mm a")}</td>
                <td>{kindLabel(r.kind)}</td>
                <td>{r.title}</td>
                <td>{money(r.amount)}</td>
                <td className="max-w-[16rem] truncate" title={r.summary}>{r.summary}</td>
                <td>{r.deletedBy?.name ?? "—"}</td>
                <td>
                  {r.restoredAt ? (
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      {t.common.alreadyRestored}
                    </span>
                  ) : (
                    <LoadingButton
                      className="btn-gold"
                      loading={restoringId === r.id}
                      onClick={async () => {
                        if (!confirm(t.common.confirmRestore)) return;
                        setRestoringId(r.id);
                        try {
                          await api("/api/deleted-history", {
                            method: "POST",
                            body: JSON.stringify({ action: "restore", id: r.id }),
                          });
                          toast(t.common.restored);
                          load();
                        } catch (e) {
                          toast(e instanceof Error ? e.message : t.common.failed);
                        } finally {
                          setRestoringId(null);
                        }
                      }}
                    >
                      {t.common.restore}
                    </LoadingButton>
                  )}
                </td>
              </tr>
            ))}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={7} style={{ color: "var(--muted)" }}>{t.common.noData}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
