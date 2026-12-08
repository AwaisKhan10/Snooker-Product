"use client";

import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/shell";
import { MoneyChart } from "@/components/charts";
import { ManualSessionModal, StartModal, StopModal } from "@/components/session-modals";
import { SessionProductsModal } from "@/components/session-products-modal";
import { Receipt } from "@/components/receipt";
import { PeriodSelect } from "@/components/period-select";
import { LoadingButton } from "@/components/loading-button";
import { SnookerTableCard, type SnookerTableTone } from "@/components/snooker-table-card";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { calculateBill, formatDuration, type BillingMethod } from "@/lib/billing";
import type { DatePreset } from "@/lib/dates";
import { money } from "@/lib/format";

const TABLE_TONES: SnookerTableTone[] = ["green", "green", "blue", "green"];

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

  function tableNumber(table: Dash["tables"][number], index: number) {
    const match = table.name.match(/(\d+)/);
    return match ? match[1]! : String(index + 1);
  }

  function tableTone(table: Dash["tables"][number], index: number): SnookerTableTone {
    if (table.sessionStatus === "PAUSED") return "amber";
    if (table.status === "PLAYING" && table.startTime) return "black";
    if (table.status === "MAINTENANCE") return "slate";
    return TABLE_TONES[index % TABLE_TONES.length]!;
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
      <div className="snooker-floor">
        {data?.tables.map((table, index) => {
          const playing = !!table.sessionId && table.startTime;
          const paused = table.sessionStatus === "PAUSED";
          const calc = tableCalc(table);
          const busy = busyId === table.id;
          return (
            <SnookerTableCard
              key={table.id}
              number={tableNumber(table, index)}
              name={table.name}
              tone={tableTone(table, index)}
              status={
                playing ? (
                  <span className="snooker-badge snooker-badge--live">
                    <span className="snooker-badge__dot" />
                    {paused ? t.table.paused : t.table.inPlay}
                  </span>
                ) : (
                  <span className="snooker-badge">
                    {table.status === "MAINTENANCE" ? t.table.maintenance : t.table.available}
                  </span>
                )
              }
              footer={
                playing ? (
                  <>
                    <button
                      type="button"
                      className="btn-end-game"
                      disabled={busy}
                      onClick={() => setStopFor(table)}
                    >
                      {t.table.endGame}
                    </button>
                    <div className="snooker-table__actions">
                      <LoadingButton className="btn-felt" onClick={() => setProductsFor(table)}>
                        {t.session.addProducts}
                      </LoadingButton>
                      {paused ? (
                        <LoadingButton className="btn-felt" loading={busy} onClick={() => resumeSession(table)}>
                          {t.table.resume}
                        </LoadingButton>
                      ) : (
                        <LoadingButton className="btn-ghost" loading={busy} onClick={() => pauseSession(table)}>
                          {t.table.stop}
                        </LoadingButton>
                      )}
                    </div>
                  </>
                ) : table.status === "MAINTENANCE" ? null : (
                  <LoadingButton
                    className="btn-gold"
                    style={{ width: "100%", borderRadius: 999 }}
                    onClick={() => setStartFor({ id: table.id, name: table.name })}
                  >
                    {t.table.start}
                  </LoadingButton>
                )
              }
            >
              {playing && calc ? (
                <>
                  <div className="snooker-table__timer">{formatDuration(calc.durationMs)}</div>
                  <div className="snooker-table__sub">{table.name}</div>
                  {table.customer ? <div className="snooker-table__sub">{table.customer}</div> : null}
                  <div className="snooker-table__bill">
                    {money(calc.automaticAmount + (table.extrasTotal || 0), data.currency)}
                  </div>
                </>
              ) : (
                <div className="snooker-table__label">{table.name}</div>
              )}
            </SnookerTableCard>
          );
        })}
      </div>

      {data ? (
        <div className="snooker-floor-stats">
          <div>
            <div className="snooker-floor-stats__value">
              {data.kpis.playing ?? 0}/{data.kpis.totalTables ?? data.tables.length}
            </div>
            <div className="snooker-floor-stats__label">{t.dashboard.playing}</div>
          </div>
          <div>
            <div className="snooker-floor-stats__value">
              {money(data.kpis.todayRevenue ?? 0, data.currency)}
            </div>
            <div className="snooker-floor-stats__label">{t.dashboard.todayRevenue}</div>
          </div>
          <div>
            <div className="snooker-floor-stats__value">{data.kpis.todayCustomers ?? 0}</div>
            <div className="snooker-floor-stats__label">{t.reports.totalCustomers}</div>
          </div>
        </div>
      ) : null}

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
