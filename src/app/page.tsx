"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { MoneyChart } from "@/components/charts";
import { ManualSessionModal, StartModal, StopModal } from "@/components/session-modals";
import { SessionProductsModal } from "@/components/session-products-modal";
import { Receipt } from "@/components/receipt";
import { PeriodSelect } from "@/components/period-select";
import { LoadingButton } from "@/components/loading-button";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { calculateBill, formatDuration, type BillingMethod } from "@/lib/billing";
import type { DatePreset } from "@/lib/dates";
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
    extrasTotal?: number;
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
  preset?: DatePreset;
};

export default function DashboardPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [preset, setPreset] = useState<DatePreset>("today");
  const [data, setData] = useState<Dash | null>(null);
  const [now, setNow] = useState(new Date());
  const [startFor, setStartFor] = useState<{ id: string; name: string } | null>(null);
  const [stopFor, setStopFor] = useState<Dash["tables"][number] | null>(null);
  const [productsFor, setProductsFor] = useState<Dash["tables"][number] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [addPaymentOpen, setAddPaymentOpen] = useState(false);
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

  async function load(showSpinner = false) {
    if (showSpinner) setLoadingDash(true);
    try {
      const d = await api<Dash>(`/api/dashboard?preset=${preset}`);
      setData(d);
    } finally {
      setLoadingDash(false);
    }
  }

  useEffect(() => {
    load(true);
    const poll = setInterval(() => load(false), 5000);
    const tick = setInterval(() => setNow(new Date()), 1000);
    const onSync = () => load(false);
    window.addEventListener("psl-sync", onSync);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener("psl-sync", onSync);
    };
  }, [preset]);

  const kpis = useMemo(() => {
    if (!data) return [];
    const k = data.kpis;
    const pendingLabel = `${k.todayPendingCount ?? k.pendingCount ?? k.unpaidCount} · ${money(k.todayPendingAmount ?? k.pendingAmount ?? k.unpaidAmount ?? 0, data.currency)}`;
    const qarzaLabel = `${k.qarzaCount ?? 0} · ${money(k.qarzaAmount ?? 0, data.currency)}`;
    // Cashier + owner both see today's revenue (owner can take hisaab from cashier)
    const revenueBlock: Array<[string, string | number]> = [
      [t.dashboard.todayRevenue, money(k.todayRevenue, data.currency)],
      [t.reports.snookerRevenue, money(k.snookerRevenue ?? 0, data.currency)],
      [t.reports.productRevenue, money(k.productRevenue ?? 0, data.currency)],
    ];
    const floor = [
      ...revenueBlock,
      [t.dashboard.totalTables, k.totalTables],
      [t.dashboard.available, k.available],
      [t.dashboard.maintenance, k.maintenance ?? 0],
      [t.dashboard.playing, k.playing],
      [t.dashboard.todayPending, pendingLabel],
      [t.dashboard.qarzaTotal, qarzaLabel],
      [t.reports.totalSessions, k.todaySessions],
      [t.reports.totalCustomers, k.todayCustomers],
    ] as Array<[string, string | number]>;
    if (!isAdmin) return floor;
    return [
      ...revenueBlock,
      [t.reports.profit, money(k.todayProfit, data.currency)],
      [t.reports.totalCustomers, k.todayCustomers],
      [t.reports.totalSessions, k.todaySessions],
      [t.dashboard.totalTables, k.totalTables],
      [t.dashboard.available, k.available],
      [t.dashboard.maintenance, k.maintenance ?? 0],
      [t.dashboard.playing, k.playing],
      [t.dashboard.todayPending, pendingLabel],
      [t.dashboard.qarzaTotal, qarzaLabel],
    ];
  }, [data, t, isAdmin]);

  function tableCalc(table: Dash["tables"][number]) {
    if (!data || !table.startTime || !table.sessionId) return null;
    const paused = table.sessionStatus === "PAUSED";
    // Stop freezes the clock at pausedAt (same as pause)
    const freezeAt = paused
      ? new Date(
          table.pausedAt
            ?? new Date(new Date(table.startTime).getTime() + (table.durationMs || 0)).toISOString(),
        )
      : null;
    return calculateBill(
      new Date(table.startTime),
      now,
      table.hourlyRate,
      data.billingMethod,
      table.pausedMs || 0,
      freezeAt,
    );
  }

  function statusLabel(table: Dash["tables"][number]) {
    if (table.sessionStatus === "PAUSED") return t.table.paused;
    if (table.status === "PLAYING" && table.startTime) return t.table.playing;
    if (table.status === "MAINTENANCE") return t.table.maintenance;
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
      toast(t.session.pausedSnack);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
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
      toast(t.session.resumedSnack);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyId(null);
    }
  }

  function ActionButtons({ table }: { table: Dash["tables"][number] }) {
    const playing = !!table.sessionId && table.startTime;
    const paused = table.sessionStatus === "PAUSED";
    const busy = busyId === table.id;
    if (!playing) {
      if (table.status === "MAINTENANCE") {
        return (
          <span className="text-sm" style={{ color: "var(--muted)" }}>
            {t.table.maintenance}
          </span>
        );
      }
      return (
        <LoadingButton className="btn-gold" onClick={() => setStartFor({ id: table.id, name: table.name })}>
          {t.table.start}
        </LoadingButton>
      );
    }
    return (
      <div className="flex flex-wrap gap-2">
        <LoadingButton className="btn-felt" onClick={() => setProductsFor(table)}>
          {t.session.addProducts}
        </LoadingButton>
        {paused ? (
          <LoadingButton className="btn-felt" loading={busy} onClick={() => resumeSession(table)}>
            {t.table.resume}
          </LoadingButton>
        ) : (
          <LoadingButton className="btn-danger" loading={busy} onClick={() => pauseSession(table)}>
            {t.table.stop}
          </LoadingButton>
        )}
        <LoadingButton className="btn-gold" onClick={() => setStopFor(table)}>
          {t.table.closeBill}
        </LoadingButton>
      </div>
    );
  }

  return (
    <AppShell>
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.dashboard.title}</h1>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <LoadingButton className="btn-gold" onClick={() => setAddPaymentOpen(true)}>
            {t.session.addPayment}
          </LoadingButton>
          {isAdmin ? (
            <>
              <span className="text-sm shrink-0" style={{ color: "var(--muted)" }}>{t.reports.period}</span>
              <PeriodSelect
                value={preset}
                onChange={setPreset}
                options={["today", "week", "month", "year"]}
              />
            </>
          ) : null}
        </div>
      </div>
      {loadingDash && !data ? (
        <p className="mb-4 text-sm" style={{ color: "var(--muted)" }}>{t.common.loading}</p>
      ) : null}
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
                    style={{
                      background: paused
                        ? "#f59e0b"
                        : playing
                          ? "#c8102e"
                          : table.status === "MAINTENANCE"
                            ? "#64748b"
                            : "#22c55e",
                      marginInlineEnd: 6,
                    }}
                  />
                  {statusLabel(table)}
                </span>
              </div>
              <div className="mt-3 text-sm" style={{ color: "var(--muted)" }}>
                {playing ? table.customer : "—"} · {data.currency}{table.hourlyRate}{t.table.perHour}
              </div>
              {playing && calc ? (
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <div className="font-mono text-2xl">{formatDuration(calc.durationMs)}</div>
                    <div className="text-[#d4af37] font-bold">
                      {money(calc.automaticAmount + (table.extrasTotal || 0), data.currency)}
                    </div>
                    {(table.extrasTotal || 0) > 0 ? (
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {t.session.snookerCharges} {money(calc.automaticAmount, data.currency)} · {t.session.products} {money(table.extrasTotal || 0, data.currency)}
                      </div>
                    ) : null}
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
                  <td>{money((calc?.automaticAmount ?? 0) + (table.extrasTotal || 0), data.currency)}</td>
                  <td><ActionButtons table={table} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isAdmin ? (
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
      ) : null}

      <div className="kpi mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-semibold">{t.payment.pendingTitle}</h3>
          <a className="text-sm underline" href="/pending" style={{ color: "var(--muted)" }}>
            {t.nav.pending}
          </a>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t.table.customer}</th>
                <th>{t.table.table}</th>
                <th>{t.session.remaining}</th>
                <th>{t.session.paymentStatus}</th>
                {isAdmin ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {(data?.debts ?? []).map((d) => (
                <tr key={d.id}>
                  <td>{d.customer?.name ?? "Walk-in"}</td>
                  <td>{d.table?.name ?? "—"}</td>
                  <td>{money(d.pendingAmount, data!.currency)}</td>
                  <td>{d.paymentStatus}</td>
                  {isAdmin ? (
                    <td>
                      <LoadingButton
                        className="btn-felt !min-h-8 text-xs"
                        loading={busyId === d.id}
                        onClick={async () => {
                          if (!confirm(t.payment.confirmMoveQarza)) return;
                          setBusyId(d.id);
                          try {
                            await api("/api/sessions", {
                              method: "POST",
                              body: JSON.stringify({ action: "moveToQarza", sessionId: d.id }),
                            });
                            toast(t.payment.movedToQarza);
                            load();
                          } catch (e) {
                            toast(e instanceof Error ? e.message : t.common.failed);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        {t.dashboard.moveToQarza}
                      </LoadingButton>
                    </td>
                  ) : null}
                </tr>
              ))}
              {(data?.debts?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} style={{ color: "var(--muted)" }}>—</td>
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
      <SessionProductsModal
        open={!!productsFor?.sessionId}
        sessionId={productsFor?.sessionId ?? ""}
        tableName={productsFor?.name ?? ""}
        customerName={productsFor?.customer}
        currency={data?.currency ?? "Rs."}
        onClose={() => setProductsFor(null)}
        onDone={() => load(false)}
      />
      {receipt && (
        <div className="modal-backdrop" onClick={() => setReceipt(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <Receipt
              clubName={data?.clubName ?? "Peshawar Snooker Lounge"}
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
      <ManualSessionModal
        open={addPaymentOpen}
        mode="payment"
        onClose={() => setAddPaymentOpen(false)}
        onDone={() => load(false)}
      />
    </AppShell>
  );
}
