"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { SelectField } from "@/components/select-field";
import { LoadingButton } from "@/components/loading-button";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";

type Pending = {
  id: string;
  pendingAmount: number;
  finalAmount: number;
  paidAmount: number;
  paymentStatus?: string;
  endTime?: string | null;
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

export default function QarzaPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [pending, setPending] = useState<Pending[]>([]);
  const [q, setQ] = useState("");
  const [amount, setAmount] = useState<Record<string, number>>({});
  const [methodById, setMethodById] = useState<Record<string, PaymentMethod>>({});
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ pending: Pending[] }>("/api/payments");
      setPending(d.pending);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const onlyQarza = pending.filter((p) => Number(p.pendingAmount) > 0);
    const term = q.trim().toLowerCase();
    if (!term) return onlyQarza;
    return onlyQarza.filter((p) => {
      const name = p.customer?.name?.toLowerCase() ?? "";
      const table = p.table?.name?.toLowerCase() ?? "";
      return name.includes(term) || table.includes(term);
    });
  }, [pending, q]);

  const totalQarza = useMemo(
    () => filtered.reduce((s, p) => s + p.pendingAmount, 0),
    [filtered],
  );

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.nav.qarza}</h1>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
        <div className="kpi">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.payment.debts}</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{filtered.length}</div>
        </div>
        <div className="kpi col-span-2 sm:col-span-2">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.remaining}</div>
          <div className="text-xl sm:text-2xl font-bold mt-1 text-[#d4af37]">{money(totalQarza)}</div>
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
              <th>{t.payment.method}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td>{p.customer?.name ?? "Walk-in"}</td>
                <td>{p.table.name}</td>
                <td>{money(p.finalAmount)}</td>
                <td>{money(p.paidAmount)}</td>
                <td className="font-bold text-[#d4af37]">{money(p.pendingAmount)}</td>
                <td className="hidden sm:table-cell">
                  {p.endTime ? format(new Date(p.endTime), "dd MMM hh:mm a") : "—"}
                </td>
                <td>
                  <SelectField
                    autoWidth
                    className="!w-32"
                    value={methodById[p.id] ?? "CASH"}
                    onChange={(e) => setMethodById({ ...methodById, [p.id]: e.target.value as PaymentMethod })}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{methodLabel(t, m)}</option>
                    ))}
                  </SelectField>
                </td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    <input
                      className="input !w-24"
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
                  </div>
                </td>
              </tr>
            ))}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={8} style={{ color: "var(--muted)" }}>{t.common.noData}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
