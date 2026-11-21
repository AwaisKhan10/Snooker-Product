"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { SelectField } from "@/components/select-field";
import { FormDialog } from "@/components/form-dialog";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { useMe } from "@/hooks/use-me";

type Payment = {
  id: string;
  amount: number;
  method: string;
  createdAt: string;
  customer?: { name: string } | null;
  session?: { table: { name: string } } | null;
  user: { name: string };
};
type Pending = {
  id: string;
  pendingAmount: number;
  finalAmount: number;
  paidAmount: number;
  customer?: { name: string } | null;
  table: { name: string };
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
  const { isAdmin, me } = useMe();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [amount, setAmount] = useState<Record<string, number>>({});
  const [methodById, setMethodById] = useState<Record<string, PaymentMethod>>({});
  const [filterMethod, setFilterMethod] = useState("");
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<Payment | null>(null);
  const [editAmount, setEditAmount] = useState(0);
  const [editMethod, setEditMethod] = useState<PaymentMethod>("CASH");
  const [savingEdit, setSavingEdit] = useState(false);

  async function load() {
    const d = await api<{ payments: Payment[]; pending: Pending[] }>("/api/payments");
    setPayments(d.payments);
    setPending(d.pending);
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

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.nav.payments}</h1>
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
              <th>{t.payment.method}</th>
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
                  <SelectField
                    autoWidth
                    className="!w-36"
                    value={methodById[p.id] ?? "CASH"}
                    onChange={(e) => setMethodById({ ...methodById, [p.id]: e.target.value as PaymentMethod })}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{methodLabel(t, m)}</option>
                    ))}
                  </SelectField>
                </td>
                <td className="flex gap-2">
                  <input
                    className="input !w-28"
                    type="number"
                    value={amount[p.id] ?? p.pendingAmount}
                    onChange={(e) => setAmount({ ...amount, [p.id]: Number(e.target.value) })}
                  />
                  <LoadingButton
                    className="btn-gold"
                    loading={receivingId === p.id}
                    onClick={async () => {
                      setReceivingId(p.id);
                      try {
                        await api("/api/payments", {
                          method: "POST",
                          body: JSON.stringify({
                            sessionId: p.id,
                            amount: amount[p.id] ?? p.pendingAmount,
                            method: methodById[p.id] ?? "CASH",
                          }),
                        });
                        toast(t.common.paymentReceived);
                        load();
                      } catch (e) {
                        toast(e instanceof Error ? e.message : t.common.failed);
                      } finally {
                        setReceivingId(null);
                      }
                    }}
                  >
                    {t.payment.receive}
                  </LoadingButton>
                </td>
              </tr>
            ))}
            {pending.length === 0 && (
              <tr>
                <td colSpan={7} style={{ color: "var(--muted)" }}>—</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h2 className="font-semibold mb-3">{t.payment.byMethod}</h2>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 mb-6">
        {byMethod.map(([method, total]) => (
          <div key={method} className="kpi">
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{methodLabel(t, method)}</div>
            <div className="text-xl font-bold mt-1">{money(total)}</div>
          </div>
        ))}
        {byMethod.length === 0 && (
          <div className="kpi" style={{ color: "var(--muted)" }}>—</div>
        )}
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
                      <LoadingButton
                        className="btn-ghost"
                        onClick={() => {
                          setEditFor(p);
                          setEditAmount(p.amount);
                          setEditMethod((p.method.toUpperCase() as PaymentMethod) || "CASH");
                        }}
                      >
                        {t.common.edit}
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

      <FormDialog
        open={!!editFor}
        title={t.common.edit}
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
                  body: JSON.stringify({ amount: editAmount, method: editMethod }),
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
        <p className="text-sm mb-1" style={{ color: "var(--muted)" }}>
          {editFor?.customer?.name ?? "—"} · {editFor?.session?.table.name ?? "—"}
        </p>
        <label className="grid gap-1 text-sm">
          {t.expense.amount}
          <input
            className="input"
            type="number"
            min={0}
            value={editAmount}
            onChange={(e) => setEditAmount(Number(e.target.value))}
          />
        </label>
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
