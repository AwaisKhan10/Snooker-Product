"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { MoneyChart } from "@/components/charts";
import { StartModal, StopModal } from "@/components/session-modals";
import { Receipt } from "@/components/receipt";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { calculateBill, formatDuration, type BillingMethod } from "@/lib/billing";
import { money } from "@/lib/format";

type Dash = {
  kpis: Record<string, number>;
  tables: Array<{
    id: string;
    name: string;
    status: string;
    customer: string | null;
    startTime: string | null;
    durationMs: number;
    hourlyRate: number;
    currentBill: number;
    sessionId: string | null;
  }>;
  recent: Array<{
    id: string;
    startTime: string;
    endTime: string;
    durationMs: number;
    automaticAmount: number;
    finalAmount: number;
    paymentStatus: string;
    customer?: { name: string } | null;
    table: { name: string };
  }>;
  charts: { revenue: Array<{ date: string; value: number }>; customers: Array<{ date: string; value: number }> };
  currency: string;
  billingMethod: BillingMethod;
  clubName: string;
};

export default function DashboardPage() {
  const { t } = useI18n();
  const [data, setData] = useState<Dash | null>(null);
  const [now, setNow] = useState(new Date());
  const [startFor, setStartFor] = useState<{ id: string; name: string } | null>(null);
  const [stopFor, setStopFor] = useState<Dash["tables"][number] | null>(null);
  const [receipt, setReceipt] = useState<null | {
    table?: { name: string };
    customer?: { name: string } | null;
    startTime: string;
    endTime?: string | null;
    durationMs: number;
    automaticAmount: number;
    discount: number;
    finalAmount: number;
    paidAmount: number;
    paymentStatus: string;
    sales?: Array<{ quantity: number; total: number; product?: { name: string } }>;
  }>(null);

  async function load() {
    const d = await api<Dash>("/api/dashboard");
    setData(d);
  }

  useEffect(() => {
    load();
    const poll = setInterval(load, 5000);
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, []);

  const kpis = useMemo(() => {
    if (!data) return [];
    const k = data.kpis;
    return [
      [t.dashboard.todayRevenue, money(k.todayRevenue, data.currency)],
      [t.dashboard.todayCustomers, k.todayCustomers],
      [t.dashboard.todaySessions, k.todaySessions],
      [t.dashboard.todayProfit, money(k.todayProfit, data.currency)],
      [t.dashboard.totalTables, k.totalTables],
      [t.dashboard.available, k.available],
      [t.dashboard.playing, k.playing],
      [t.dashboard.unpaid, k.unpaidCount],
    ];
  }, [data, t]);

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl mb-5">{t.dashboard.title}</h1>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
        {kpis.map(([label, value]) => (
          <div key={String(label)} className="kpi">
            <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>{label}</div>
            <div className="text-lg sm:text-2xl font-bold mt-1">{value}</div>
          </div>
        ))}
      </div>

      <h2 className="text-lg font-semibold mb-3">{t.dashboard.tableStatus}</h2>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
        {data?.tables.map((table) => {
          const playing = table.status === "PLAYING" && table.startTime;
          const calc = playing
            ? calculateBill(new Date(table.startTime!), now, table.hourlyRate, data.billingMethod)
            : null;
          return (
            <div key={table.id} className="kpi">
              <div className="flex items-center justify-between">
                <div className="font-[family-name:var(--font-display)] text-xl">{table.name}</div>
                <span className="text-sm font-semibold">
                  <span className="ball" style={{ background: playing ? "#c8102e" : "#22c55e", marginInlineEnd: 6 }} />
                  {playing ? t.table.playing : t.table.available}
                </span>
              </div>
              <div className="mt-3 text-sm" style={{ color: "var(--muted)" }}>
                {playing ? table.customer : "—"} · {data.currency}{table.hourlyRate}{t.table.perHour}
              </div>
              {playing && calc ? (
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="font-mono text-2xl">{formatDuration(calc.durationMs)}</div>
                    <div className="text-[#d4af37] font-bold">{money(calc.automaticAmount, data.currency)}</div>
                    <div className="text-xs">{table.startTime && format(new Date(table.startTime), "hh:mm a")}</div>
                  </div>
                  <button className="btn btn-danger" onClick={() => setStopFor(table)}>{t.table.stop}</button>
                </div>
              ) : (
                <button className="btn btn-gold mt-4" onClick={() => setStartFor({ id: table.id, name: table.name })}>
                  {t.table.start}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="table-wrap mb-6 hidden md:block">
        <table className="data">
          <thead>
            <tr>
              <th>{t.table.table}</th>
              <th>{t.table.status}</th>
              <th>{t.table.customer}</th>
              <th>{t.table.startTime}</th>
              <th>{t.table.duration}</th>
              <th>{t.table.rate}</th>
              <th>{t.table.currentBill}</th>
              <th>{t.table.action}</th>
            </tr>
          </thead>
          <tbody>
            {data?.tables.map((table) => {
              const playing = table.status === "PLAYING" && table.startTime;
              const calc = playing
                ? calculateBill(new Date(table.startTime!), now, table.hourlyRate, data.billingMethod)
                : null;
              return (
                <tr key={table.id}>
                  <td>{table.name}</td>
                  <td>{playing ? `🔴 ${t.table.playing}` : `🟢 ${t.table.available}`}</td>
                  <td>{table.customer ?? "—"}</td>
                  <td>{table.startTime ? format(new Date(table.startTime), "hh:mm a") : "—"}</td>
                  <td className="font-mono">{calc ? formatDuration(calc.durationMs) : "—"}</td>
                  <td>{money(table.hourlyRate, data.currency)}{t.table.perHour}</td>
                  <td>{money(calc?.automaticAmount ?? 0, data.currency)}</td>
                  <td>
                    {playing ? (
                      <button className="btn btn-danger" onClick={() => setStopFor(table)}>{t.table.stop}</button>
                    ) : (
                      <button className="btn btn-gold" onClick={() => setStartFor({ id: table.id, name: table.name })}>{t.table.start}</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mb-6">
        <div className="kpi">
          <h3 className="mb-3 font-semibold">{t.dashboard.revenueGraph}</h3>
          <MoneyChart data={data?.charts.revenue ?? []} />
        </div>
        <div className="kpi">
          <h3 className="mb-3 font-semibold">{t.dashboard.customerGraph}</h3>
          <MoneyChart data={data?.charts.customers ?? []} color="#148a4a" />
        </div>
      </div>

      <div className="kpi">
        <h3 className="mb-3 font-semibold">{t.dashboard.recent}</h3>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t.table.table}</th>
                <th>{t.table.customer}</th>
                <th>{t.session.final}</th>
                <th>{t.session.paymentStatus}</th>
              </tr>
            </thead>
            <tbody>
              {data?.recent.map((s) => (
                <tr key={s.id}>
                  <td>{s.table.name}</td>
                  <td>{s.customer?.name ?? "Walk-in"}</td>
                  <td>{money(s.finalAmount, data.currency)}</td>
                  <td>{s.paymentStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <StartModal
        open={!!startFor}
        tableId={startFor?.id ?? ""}
        tableName={startFor?.name ?? ""}
        onClose={() => setStartFor(null)}
        onDone={load}
      />
      <StopModal
        open={!!stopFor}
        session={
          stopFor?.sessionId
            ? {
                id: stopFor.sessionId,
                startTime: stopFor.startTime!,
                hourlyRate: stopFor.hourlyRate,
                customer: stopFor.customer ? { name: stopFor.customer } : null,
              }
            : null
        }
        method={data?.billingMethod ?? "PER_MINUTE"}
        currency={data?.currency ?? "Rs."}
        onClose={() => setStopFor(null)}
        onDone={(closed) => {
          load();
          if (closed && typeof closed === "object") setReceipt(closed as typeof receipt);
        }}
      />
      {receipt && (
        <div className="modal-backdrop" onClick={() => setReceipt(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <Receipt
              clubName={data?.clubName ?? "Snooker Club"}
              currency={data?.currency ?? "Rs."}
              session={receipt}
            />
            <div className="no-print mt-4 flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setReceipt(null)}>OK</button>
              <button className="btn btn-gold" onClick={() => window.print()}>{t.session.receipt}</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
