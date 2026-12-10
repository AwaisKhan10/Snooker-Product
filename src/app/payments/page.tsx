"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { SelectField } from "@/components/select-field";
import { FormDialog } from "@/components/form-dialog";
import { NumberField } from "@/components/number-field";
import { ReceivePaymentModal, type ReceivePending } from "@/components/receive-payment-modal";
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
  user: { name: string };
};
type Pending = ReceivePending;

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
  const { isAdmin, me } = useMe();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [filterMethod, setFilterMethod] = useState("");
  const [receiveFor, setReceiveFor] = useState<Pending | null>(null);
  const [receiving, setReceiving] = useState(false);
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
      const d = await api<{ payments: Payment[]; pending: Pending[] }>("/api/payments");
      setPayments(d.payments);
      setPending(d.pending);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const visiblePayments = useMemo(() => {
    if (isAdmin) return payments;
    return payments.filter((p) => p.user.name === me?.name);
  }, [payments, isAdmin, me?.name]);

  const filteredPayments = useMemo(
    () => (filterMethod ? visiblePayments.filter((p) => p.method === filterMethod) : visiblePayments),
    [visiblePayments, filterMethod],
  );

  const byMethod = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of visiblePayments) {
      map.set(p.method, (map.get(p.method) ?? 0) + p.amount);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [visiblePayments]);

  const collectedTotal = useMemo(
    () => visiblePayments.reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [visiblePayments],
  );

  const pendingTotal = useMemo(
    () => pending.reduce((sum, p) => sum + Number(p.pendingAmount || 0), 0),
    [pending],
  );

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

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.collectedTotal}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1 text-[#d4af37]">{money(collectedTotal)}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.pendingTotal}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{money(pendingTotal)}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.pendingCount}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{pending.length}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            {t.payment.paymentCount}
          </div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{visiblePayments.length}</div>
        </div>
      </div>

      <h2 className="font-semibold mb-3">
        {isAdmin ? t.payment.byMethod : t.payment.myCollections}
      </h2>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
        {byMethod.map(([method, total]) => (
          <div key={method} className="kpi">
            <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
              {methodLabel(t, method)}
            </div>
            <div className="text-xl font-bold mt-1">{money(total)}</div>
          </div>
        ))}
        {byMethod.length === 0 && (
          <div className="kpi" style={{ color: "var(--muted)" }}>—</div>
        )}
      </div>

      <h2 className="font-semibold mb-3">{t.payment.debts}</h2>
      <div className="table-wrap mb-6">
        <table className="data">
          <thead>
            <tr>
              <th>{t.table.table}</th>
              <th>{t.table.customer}</th>
              <th>{t.session.final}</th>
              <th>{t.session.paid}</th>
              <th>{t.session.remaining}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {pending.map((p) => (
              <tr key={p.id}>
                <td>{p.table.name}</td>
                <td>{p.customer?.name ?? "Walk-in"}</td>
                <td>{money(p.finalAmount)}</td>
                <td>{money(p.paidAmount)}</td>
                <td>{money(p.pendingAmount)}</td>
                <td>
                  <LoadingButton className="btn-gold" onClick={() => setReceiveFor(p)}>
                    {t.payment.receive}
                  </LoadingButton>
                </td>
              </tr>
            ))}
            {pending.length === 0 && (
              <tr>
                <td colSpan={6} style={{ color: "var(--muted)" }}>—</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="font-semibold">{t.nav.payments}</h2>
        <SelectField autoWidth className="!w-44" value={filterMethod} onChange={(e) => setFilterMethod(e.target.value)}>
          <option value="">{t.payment.allMethods}</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>{methodLabel(t, m)}</option>
          ))}
        </SelectField>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Date</th>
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
                <td>{format(new Date(p.createdAt), "dd MMM hh:mm a")}</td>
                <td>{p.customer?.name ?? "—"}</td>
                <td>{p.session?.table.name ?? "—"}</td>
                <td>{money(p.amount)}</td>
                <td>{methodLabel(t, p.method)}</td>
                <td>{p.user.name}</td>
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
          </tbody>
        </table>
      </div>

      <ManualSessionModal
        open={addOpen}
        mode="payment"
        onClose={() => setAddOpen(false)}
        onDone={load}
      />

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
