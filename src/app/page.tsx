"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { MoneyChart } from "@/components/charts";
import { StartModal, StopModal } from "@/components/session-modals";
import { Receipt } from "@/components/receipt";
import { Snackbar, type SnackbarState } from "@/components/snackbar";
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
    sessionStatus: string | null;
    pausedAt: string | null;
    pausedMs: number;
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
  debts: Array<{
    id: string;
    pendingAmount: number;
    finalAmount: number;
    paidAmount: number;
    paymentStatus: string;
    endTime?: string | null;
    customer?: { name: string } | null;
    table?: { name: string } | null;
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [snack, setSnack] = useState<SnackbarState>(null);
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
      [t.dashboard.unpaid, `${k.unpaidCount} · ${money(k.unpaidAmount ?? 0, data.currency)}`],
    ];
  }, [data, t]);

  function tableCalc(table: Dash["tables"][number]) {
    if (!data || !table.startTime || !table.sessionId) return null;
    const paused = table.sessionStatus === "PAUSED";
    return calculateBill(
      new Date(table.startTime),
      now,
      table.hourlyRate,
      data.billingMethod,
      table.pausedMs || 0,
      paused && table.pausedAt ? new Date(table.pausedAt) : null,
    );
  }

  function statusLabel(table: Dash["tables"][number]) {
    if (table.sessionStatus === "PAUSED") return t.table.paused;
    if (table.status === "PLAYING" && table.startTime) return t.table.playing;
    return t.table.available;
  }

  async function pauseSession(table: Dash["tables"][number]) {
    if (!table.sessionId) return;
    setBusyId(table.id);
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ action: "pause", sessionId: table.sessionId }),
      });
      setSnack({ message: t.session.pausedSnack, id: Date.now() });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function resumeSession(table: Dash["tables"][number]) {
    if (!table.sessionId) return;
    setBusyId(table.id);
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ action: "resume", sessionId: table.sessionId }),
      });
      setSnack({ message: t.session.resumedSnack, id: Date.now() });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  function ActionButtons({ table }: { table: Dash["tables"][number] }) {
    const playing = !!table.sessionId && table.startTime;
    const paused = table.sessionStatus === "PAUSED";
    if (!playing) {
      return (
        <button className="btn btn-gold" onClick={() => setStartFor({ id: table.id, name: table.name })}>
          {t.table.start}
        </button>
      );
    }
    return (
      <div className="flex flex-wrap gap-2">
        {paused ? (
          <button className="btn btn-felt" disabled={busyId === table.id} onClick={() => resumeSession(table)}>
            {t.table.resume}
          </button>
        ) : (
          <button className="btn btn-ghost" disabled={busyId === table.id} onClick={() => pauseSession(table)}>
            {t.table.stop}
          </button>
        )}
        <button className="btn btn-danger" onClick={() => setStopFor(table)}>{t.table.closeBill}</button>
      </div>
    );
  }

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
          const playing = !!table.sessionId && table.startTime;
          const paused = table.sessionStatus === "PAUSED";
          const calc = tableCalc(table);
          return (
            <div key={table.id} className="kpi">
              <div className="flex items-center justify-between">
                <div className="font-[family-name:var(--font-display)] text-xl">{table.name}</div>
                <span className="text-sm font-semibold">
                  <span
                    className="ball"
                    style={{ background: paused ? "#f59e0b" : playing ? "#c8102e" : "#22c55e", marginInlineEnd: 6 }}
                  />
                  {statusLabel(table)}
                </span>
              </div>
              <div className="mt-3 text-sm" style={{ color: "var(--muted)" }}>
                {playing ? table.customer : "—"} · {data.currency}{table.hourlyRate}{t.table.perHour}
              </div>
              {playing && calc ? (
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <div className="font-mono text-2xl">{formatDuration(calc.durationMs)}</div>
                    <div className="text-[#d4af37] font-bold">{money(calc.automaticAmount, data.currency)}</div>
                    <div className="text-xs">{table.startTime && format(new Date(table.startTime), "hh:mm a")}</div>
                  </div>
                  <ActionButtons table={table} />
                </div>
              ) : (
                <div className="mt-4">
                  <ActionButtons table={table} />
                </div>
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
              const playing = !!table.sessionId && table.startTime;
              const calc = tableCalc(table);
              return (
                <tr key={table.id}>
                  <td>{table.name}</td>
                  <td>{statusLabel(table)}</td>
                  <td>{table.customer ?? "—"}</td>
                  <td>{table.startTime ? format(new Date(table.startTime), "hh:mm a") : "—"}</td>
                  <td className="font-mono">{calc ? formatDuration(calc.durationMs) : "—"}</td>
                  <td>{money(table.hourlyRate, data.currency)}{t.table.perHour}</td>
                  <td>{money(calc?.automaticAmount ?? 0, data.currency)}</td>
                  <td><ActionButtons table={table} /></td>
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

      <div className="kpi mb-6">
        <h3 className="mb-3 font-semibold">{t.payment.debts}</h3>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t.table.customer}</th>
                <th>{t.table.table}</th>
                <th>{t.session.remaining}</th>
                <th>{t.session.paymentStatus}</th>
              </tr>
            </thead>
            <tbody>
              {(data?.debts ?? []).map((d) => (
                <tr key={d.id}>
                  <td>{d.customer?.name ?? "Walk-in"}</td>
                  <td>{d.table?.name ?? "—"}</td>
                  <td>{money(d.pendingAmount, data!.currency)}</td>
                  <td>{d.paymentStatus}</td>
                </tr>
              ))}
              {(data?.debts?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={4} style={{ color: "var(--muted)" }}>—</td>
                </tr>
              )}
            </tbody>
          </table>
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
                status: stopFor.sessionStatus ?? "ACTIVE",
                pausedAt: stopFor.pausedAt,
                pausedMs: stopFor.pausedMs,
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
      <Snackbar snack={snack} onClose={() => setSnack(null)} />
    </AppShell>
  );
}
