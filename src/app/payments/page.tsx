"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { SelectField } from "@/components/select-field";
import { FormDialog } from "@/components/form-dialog";
import { NumberField } from "@/components/number-field";
import { ManualSessionModal } from "@/components/session-modals";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { applyAdjustments, formatDurationHuman, roundMoney } from "@/lib/billing";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";
import { useMe } from "@/hooks/use-me";

type SaleLine = {
  id?: string;
  quantity: number;
  total: number;
  product?: { name: string };
};

type PaymentSession = {
  id: string;
  table: { name: string };
  startTime: string;
  endTime?: string | null;
  durationMs: number;
  automaticAmount: number;
  discount: number;
  discountReason?: string | null;
  manualAdjustment?: number;
  finalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paymentStatus: string;
  sales?: SaleLine[];
};

type Payment = {
  id: string;
  amount: number;
  method: string;
  createdAt: string;
  customer?: { name: string } | null;
  session?: PaymentSession | null;
  user: { name: string; role?: "ADMIN" | "STAFF" };
};
function methodLabel(t: ReturnType<typeof useI18n>["t"], method: string) {
  const key = method.toUpperCase() as PaymentMethod;
  const map: Record<PaymentMethod, string> = {
    CASH: t.payment.cash,
    EASYPAISA: t.payment.easypaisa,
    JAZZCASH: t.payment.jazzcash,
    CARD: t.payment.card,
    BANK: t.payment.bank,
    OTHER: t.payment.other,
  };
  return map[key] ?? method;
}

export default function PaymentsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [filterMethod, setFilterMethod] = useState("");
  const [filterReceiver, setFilterReceiver] = useState<"all" | "owner" | "staff">("all");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [addOpen, setAddOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<Payment | null>(null);
  const [editDiscount, setEditDiscount] = useState(0);
  const [editAmount, setEditAmount] = useState(0);
  const [editMethod, setEditMethod] = useState<PaymentMethod>("CASH");
  const [editReason, setEditReason] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ payments: Payment[] }>("/api/payments");
      setPayments(d.payments);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const isToday = (iso: string) => {
    const d = new Date(iso);
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  };

  const isOwnerPayment = (p: Payment) =>
    p.user.role === "ADMIN" || /owner|admin/i.test(p.user.name);

  /** Today’s payments — same for owner + staff. */
  const visiblePayments = useMemo(
    () => payments.filter((p) => isToday(p.createdAt)),
    [payments],
  );

  const scopedPayments = useMemo(() => {
    if (filterReceiver === "owner") return visiblePayments.filter(isOwnerPayment);
    if (filterReceiver === "staff") return visiblePayments.filter((p) => !isOwnerPayment(p));
    return visiblePayments;
  }, [visiblePayments, filterReceiver]);

  const filteredPayments = useMemo(() => {
    const rows = filterMethod
      ? scopedPayments.filter((p) => p.method === filterMethod)
      : scopedPayments.slice();
    rows.sort((a, b) => {
      const diff = +new Date(a.createdAt) - +new Date(b.createdAt);
      return sortOrder === "asc" ? diff : -diff;
    });
    return rows;
  }, [scopedPayments, filterMethod, sortOrder]);

  const todayCash = useMemo(
    () =>
      scopedPayments
        .filter((p) => p.method.toUpperCase() === "CASH")
        .reduce((s, p) => s + Number(p.amount || 0), 0),
    [scopedPayments],
  );

  const todayEasypaisa = useMemo(
    () =>
      scopedPayments
        .filter((p) => p.method.toUpperCase() === "EASYPAISA")
        .reduce((s, p) => s + Number(p.amount || 0), 0),
    [scopedPayments],
  );

  const todayMyCollection = useMemo(() => todayCash + todayEasypaisa, [todayCash, todayEasypaisa]);

  /** Product share of today’s payments (so owner can settle with staff). */
  const todayProductSales = useMemo(() => {
    let total = 0;
    for (const p of scopedPayments) {
      const session = p.session;
      const amount = Number(p.amount) || 0;
      // Direct POS sale (no table) — full amount is product
      if (!session) {
        total += amount;
        continue;
      }
      const extras = (session.sales ?? []).reduce((s, line) => s + Number(line.total || 0), 0);
      if (extras <= 0) continue;
      const final = Number(session.finalAmount) || 0;
      if (final <= 0) {
        total += Math.min(amount, extras);
      } else {
        total += amount * (extras / final);
      }
    }
    return roundMoney(total);
  }, [scopedPayments]);

  const editSession = editFor?.session ?? null;
  const editExtras = useMemo(
    () => (editSession?.sales ?? []).reduce((sum, line) => sum + Number(line.total || 0), 0),
    [editSession],
  );
  const editFinal = useMemo(() => {
    if (!editSession) return editAmount;
    const snooker = applyAdjustments(
      editSession.automaticAmount,
      editDiscount,
      editSession.manualAdjustment || 0,
    );
    return roundMoney(snooker + editExtras);
  }, [editSession, editDiscount, editExtras, editAmount]);
  const editRemaining = Math.max(0, roundMoney(editFinal - editAmount));

  function openEdit(p: Payment) {
    setEditFor(p);
    setEditDiscount(p.session?.discount ?? 0);
    setEditAmount(p.amount);
    setEditMethod((p.method.toUpperCase() as PaymentMethod) || "CASH");
    setEditReason(p.session?.discountReason ?? "");
  }

  function setEditPaid(value: number) {
    const next = Number.isFinite(value) ? Math.max(0, roundMoney(value)) : 0;
    setEditAmount(editSession ? Math.min(editFinal, next) : next);
  }

  if (loading && payments.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="kpis" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.nav.payments}</h1>
        <LoadingButton className="btn-gold" onClick={() => setAddOpen(true)}>
          {t.session.addPayment}
        </LoadingButton>
      </div>

      <h2 className="font-semibold mb-3">
        {`${t.payment.myCollections} · ${t.reports.today}`}
      </h2>
      <div className="grid grid-cols-1 gap-3 mb-6 sm:grid-cols-2 lg:grid-cols-4">
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.todayMyCollection}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1 text-[#d4af37]">{money(todayMyCollection)}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.cash}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{money(todayCash)}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.easypaisa}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{money(todayEasypaisa)}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.productSalesToday}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1 text-[#7dcea0]">{money(todayProductSales)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="font-semibold">{t.nav.payments}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            autoWidth
            className="!w-48"
            value={filterReceiver}
            onChange={(e) => setFilterReceiver(e.target.value as "all" | "owner" | "staff")}
            aria-label={t.payment.receivedBy}
          >
            <option value="all">{t.payment.allReceivers}</option>
            <option value="owner">{t.payment.ownerReceived}</option>
            <option value="staff">{t.payment.staffReceived}</option>
          </SelectField>
          <SelectField
            autoWidth
            className="!w-44"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as "asc" | "desc")}
            aria-label={t.common.filter}
          >
            <option value="desc">{t.payment.sortNewest}</option>
            <option value="asc">{t.payment.sortOldest}</option>
          </SelectField>
          <SelectField autoWidth className="!w-44" value={filterMethod} onChange={(e) => setFilterMethod(e.target.value)}>
            <option value="">{t.payment.allMethods}</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{methodLabel(t, m)}</option>
            ))}
          </SelectField>
        </div>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Date / Time</th>
              <th>{t.table.customer}</th>
              <th>{t.table.table}</th>
              <th>{t.expense.amount}</th>
              <th>{t.payment.method}</th>
              <th>Staff</th>
              {isAdmin ? <th></th> : null}
            </tr>
          </thead>
          <tbody>
            {filteredPayments.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap">
                  <div className="font-medium">{format(new Date(p.createdAt), "dd MMM yyyy")}</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    {format(new Date(p.createdAt), "hh:mm:ss a")}
                  </div>
                </td>
                <td>{p.customer?.name ?? (p.session ? "—" : t.products.posLabel)}</td>
                <td>{p.session?.table.name ?? t.products.posLabel}</td>
                <td>{money(p.amount)}</td>
                <td>{methodLabel(t, p.method)}</td>
                <td>
                  <div className="font-medium">{p.user.name}</div>
                  {isOwnerPayment(p) ? (
                    <div className="text-xs font-semibold text-[#d4af37]">{t.payment.ownerBadge}</div>
                  ) : null}
                </td>
                {isAdmin ? (
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <LoadingButton className="btn-ghost" onClick={() => openEdit(p)}>
                        {t.common.edit}
                      </LoadingButton>
                      <LoadingButton
                        className="btn-ghost"
                        loading={undoingId === p.id}
                        onClick={async () => {
                          if (!confirm(t.common.confirmUndoPayment)) return;
                          setUndoingId(p.id);
                          try {
                            await api(`/api/payments/${p.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ action: "undo" }),
                            });
                            toast(t.common.paymentUndone);
                            load();
                          } catch (e) {
                            toast(e instanceof Error ? e.message : t.common.failed);
                          } finally {
                            setUndoingId(null);
                          }
                        }}
                      >
                        {t.common.undo}
                      </LoadingButton>
                      <LoadingButton
                        className="btn-ghost"
                        loading={deletingId === p.id}
                        onClick={async () => {
                          if (!confirm(t.common.confirmDeletePayment)) return;
                          setDeletingId(p.id);
                          try {
                            await api(`/api/payments/${p.id}`, { method: "DELETE" });
                            toast(t.common.deleted);
                            load();
                          } catch (e) {
                            toast(e instanceof Error ? e.message : t.common.failed);
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                      >
                        {t.common.delete}
                      </LoadingButton>
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
            {filteredPayments.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 7 : 6} style={{ color: "var(--muted)" }}>
                  {t.common.noData}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ManualSessionModal
        open={addOpen}
        mode="payment"
        onClose={() => setAddOpen(false)}
        onDone={load}
      />

      <FormDialog
        open={!!editFor}
        title={t.session.receipt}
        onClose={() => setEditFor(null)}
        footer={
          <LoadingButton
            className="btn-gold"
            loading={savingEdit}
            onClick={async () => {
              if (!editFor) return;
              setSavingEdit(true);
              try {
                await api(`/api/payments/${editFor.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    amount: editAmount,
                    method: editMethod,
                    discount: editSession ? editDiscount : undefined,
                    adjustmentReason: editSession && editDiscount > 0 ? editReason.trim() || undefined : undefined,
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
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          {editFor?.customer?.name ?? "—"} · {editSession?.table.name ?? "—"}
          {editSession?.startTime
            ? ` · ${format(new Date(editSession.startTime), "hh:mm a")}${
                editSession.endTime ? ` → ${format(new Date(editSession.endTime), "hh:mm a")}` : ""
              }`
            : ""}
        </p>

        {editSession ? (
          <>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="kpi">
                {t.table.duration}
                <div className="text-lg font-bold">{formatDurationHuman(editSession.durationMs || 0)}</div>
              </div>
              <div className="kpi">
                {t.session.autoBill}
                <div className="text-lg font-bold">{money(editSession.automaticAmount)}</div>
              </div>
            </div>

            {(editSession.sales?.length ?? 0) > 0 && (
              <div className="table-wrap">
                <table className="data text-sm">
                  <thead>
                    <tr>
                      <th>{t.session.itemName}</th>
                      <th>{t.session.qty}</th>
                      <th>{t.session.itemPrice}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {editSession.sales!.map((line, i) => (
                      <tr key={line.id ?? `${line.product?.name}-${i}`}>
                        <td>{line.product?.name ?? "Item"}</td>
                        <td>{line.quantity ?? 1}</td>
                        <td>{money(line.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>{t.session.snookerCharges}: {money(editSession.automaticAmount)}</div>
              <div>{t.session.products}: {money(editExtras)}</div>
            </div>

            <label className="grid gap-1 text-sm">
              {t.session.discount}
              <NumberField
                min={0}
                step="1"
                placeholder="e.g. 50"
                value={editDiscount}
                onChange={(n) => {
                  const next = Math.max(0, n);
                  setEditDiscount(next);
                  const snooker = applyAdjustments(
                    editSession.automaticAmount,
                    next,
                    editSession.manualAdjustment || 0,
                  );
                  const nextFinal = roundMoney(snooker + editExtras);
                  if (editAmount > nextFinal) setEditAmount(nextFinal);
                }}
              />
            </label>

            <label className="grid gap-1 text-sm">
              {t.session.reason}
              <input
                className="input"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Customer discount"
              />
            </label>

            <div className="kpi grid gap-3">
              <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <div>
                  <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.final}</div>
                  <div className="text-lg font-bold mt-1">{money(editFinal)}</div>
                </div>
                <div>
                  <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.paid}</div>
                  <div className="text-lg font-bold mt-1">{money(Math.min(editAmount, editFinal))}</div>
                </div>
                <div>
                  <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.pendingQarza}</div>
                  <div className="text-lg font-bold mt-1 text-[#d4af37]">{money(editRemaining)}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-ghost" onClick={() => setEditPaid(editFinal)}>
                  {t.session.payFull}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    const beforeDiscount = roundMoney(
                      editSession.automaticAmount + (editSession.manualAdjustment || 0) + editExtras,
                    );
                    setEditDiscount(Math.max(0, roundMoney(beforeDiscount - editAmount)));
                  }}
                >
                  {t.payment.discounted}
                </button>
              </div>

              <label className="grid gap-1 text-sm">
                {t.session.paidNow}
                <NumberField
                  min={0}
                  max={editFinal}
                  value={editAmount}
                  onChange={(n) => setEditPaid(n)}
                />
              </label>

              {editRemaining > 0 ? (
                <p className="text-sm text-[#d4af37]">
                  {t.session.qarzaHint.replace("{amount}", money(editRemaining))}
                </p>
              ) : (
                <p className="text-sm" style={{ color: "var(--muted)" }}>{t.session.fullyPaidHint}</p>
              )}
            </div>
          </>
        ) : (
          <label className="grid gap-1 text-sm">
            {t.expense.amount}
            <NumberField
              min={0}
              value={editAmount}
              onChange={(n) => setEditAmount(Math.max(0, n))}
            />
          </label>
        )}

        <label className="grid gap-1 text-sm">
          {t.payment.method}
          <SelectField value={editMethod} onChange={(e) => setEditMethod(e.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{methodLabel(t, m)}</option>
            ))}
          </SelectField>
        </label>
      </FormDialog>
    </AppShell>
  );
}
