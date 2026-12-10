"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { LoadingButton } from "@/components/loading-button";
import { ReceivePaymentModal, type ReceivePending } from "@/components/receive-payment-modal";
import { PageShimmer } from "@/components/shimmer";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";

type Pending = ReceivePending & {
  customer?: { name: string; phone?: string | null } | null;
  endTime?: string | null;
};

export default function PendingPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [rows, setRows] = useState<Pending[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [receiveFor, setReceiveFor] = useState<Pending | null>(null);
  const [receiving, setReceiving] = useState(false);
  const [editFor, setEditFor] = useState<Pending | null>(null);
  const [editName, setEditName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ pending: Pending[] }>("/api/payments");
      setRows(d.pending ?? []);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((p) => {
      const name = p.customer?.name?.toLowerCase() ?? "";
      const phone = p.customer?.phone?.toLowerCase() ?? "";
      const table = p.table?.name?.toLowerCase() ?? "";
      return name.includes(term) || phone.includes(term) || table.includes(term);
    });
  }, [rows, q]);

  const total = useMemo(() => filtered.reduce((s, p) => s + p.pendingAmount, 0), [filtered]);

  if (loading && rows.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="table" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.nav.pending}</h1>
      </div>

      <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>{t.payment.pendingHint}</p>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
        <div className="kpi">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.payment.pendingTitle}</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{filtered.length}</div>
        </div>
        <div className="kpi col-span-2 sm:col-span-2">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.remaining}</div>
          <div className="text-xl sm:text-2xl font-bold mt-1 text-[#d4af37]">{money(total)}</div>
        </div>
      </div>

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
              <th>{t.table.customer}</th>
              <th>{t.table.table}</th>
              <th>{t.session.final}</th>
              <th>{t.session.paid}</th>
              <th>{t.session.remaining}</th>
              <th className="hidden sm:table-cell">Date</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="font-medium">{p.customer?.name ?? "Walk-in"}</div>
                  <button
                    type="button"
                    className="text-xs underline mt-1"
                    style={{ color: "var(--muted)" }}
                    onClick={() => {
                      setEditFor(p);
                      setEditName(
                        p.customer?.name && p.customer.name !== "Walk-in" ? p.customer.name : "",
                      );
                    }}
                  >
                    {t.common.edit}
                  </button>
                </td>
                <td>{p.table.name}</td>
                <td>{money(p.finalAmount)}</td>
                <td>{money(p.paidAmount)}</td>
                <td className="font-bold text-[#d4af37]">{money(p.pendingAmount)}</td>
                <td className="hidden sm:table-cell">
                  {p.endTime ? format(new Date(p.endTime), "dd MMM hh:mm a") : "—"}
                </td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    <LoadingButton className="btn-gold" onClick={() => setReceiveFor(p)}>
                      {t.payment.receive}
                    </LoadingButton>
                    {isAdmin ? (
                      <LoadingButton
                        className="btn-felt"
                        loading={movingId === p.id}
                        onClick={async () => {
                          if (!confirm(t.payment.confirmMoveQarza)) return;
                          setMovingId(p.id);
                          try {
                            await api("/api/sessions", {
                              method: "POST",
                              body: JSON.stringify({ action: "moveToQarza", sessionId: p.id }),
                            });
                            toast(t.payment.movedToQarza);
                            load();
                          } catch (e) {
                            toast(e instanceof Error ? e.message : t.common.failed);
                          } finally {
                            setMovingId(null);
                          }
                        }}
                      >
                        {t.payment.moveToQarza}
                      </LoadingButton>
                    ) : null}
                  </div>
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

      <ReceivePaymentModal
        open={!!receiveFor}
        pending={receiveFor}
        saving={receiving}
        onClose={() => setReceiveFor(null)}
        onSubmit={async ({ amount, method, discount, discountReason }) => {
          if (!receiveFor) return;
          setReceiving(true);
          try {
            await api("/api/payments", {
              method: "POST",
              body: JSON.stringify({
                sessionId: receiveFor.id,
                amount,
                method,
                discount,
                adjustmentReason: discountReason || undefined,
              }),
            });
            toast(t.common.paymentReceived);
            setReceiveFor(null);
            load();
          } catch (e) {
            toast(e instanceof Error ? e.message : t.common.failed);
          } finally {
            setReceiving(false);
          }
        }}
      />

      <FormDialog
        open={!!editFor}
        title={t.common.edit}
        onClose={() => setEditFor(null)}
        footer={
          <LoadingButton
            className="btn-gold"
            loading={savingEdit}
            onClick={async () => {
              if (!editFor || !editName.trim()) return;
              setSavingEdit(true);
              try {
                await api("/api/sessions", {
                  method: "POST",
                  body: JSON.stringify({
                    action: "updateCustomer",
                    sessionId: editFor.id,
                    customerName: editName.trim(),
                  }),
                });
                toast(t.common.updated);
                setEditFor(null);
                load();
              } catch (e) {
                toast(e instanceof Error ? e.message : t.common.failed);
              } finally {
                setSavingEdit(false);
              }
            }}
          >
            {t.common.save}
          </LoadingButton>
        }
      >
        <label className="grid gap-1 text-sm">
          {t.customer.name}
          <input
            className="input"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            autoFocus
          />
        </label>
      </FormDialog>
    </AppShell>
  );
}
