"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";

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

export default function PaymentsPage() {
  const { t } = useI18n();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [amount, setAmount] = useState<Record<string, number>>({});

  async function load() {
    const d = await api<{ payments: Payment[]; pending: Pending[] }>("/api/payments");
    setPayments(d.payments);
    setPending(d.pending);
  }
  useEffect(() => { load(); }, []);

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.nav.payments}</h1>
      <h2 className="font-semibold mb-3">{t.dashboard.unpaid}</h2>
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
                <td className="flex gap-2">
                  <input className="input !w-28" type="number" value={amount[p.id] ?? p.pendingAmount} onChange={(e) => setAmount({ ...amount, [p.id]: Number(e.target.value) })} />
                  <button className="btn btn-gold" onClick={async () => {
                    await api("/api/payments", { method: "POST", body: JSON.stringify({ sessionId: p.id, amount: amount[p.id] ?? p.pendingAmount }) });
                    load();
                  }}>{t.payment.receive}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="font-semibold mb-3">{t.nav.payments}</h2>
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
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{format(new Date(p.createdAt), "dd MMM hh:mm a")}</td>
                <td>{p.customer?.name ?? "—"}</td>
                <td>{p.session?.table.name ?? "—"}</td>
                <td>{money(p.amount)}</td>
                <td>{p.method}</td>
                <td>{p.user.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
