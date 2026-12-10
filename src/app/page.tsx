"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { ManualSessionModal, StartModal, StopModal } from "@/components/session-modals";
import { SessionProductsModal } from "@/components/session-products-modal";
import { Receipt } from "@/components/receipt";
import { LoadingButton } from "@/components/loading-button";
import { SnookerTableCard, type SnookerTableTone } from "@/components/snooker-table-card";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { useLivePoll } from "@/hooks/use-live-poll";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import { api } from "@/lib/client-api";
import { calculateBill, formatDuration, type BillingMethod } from "@/lib/billing";
import { money } from "@/lib/format";

/** Idle / available tables — each seat gets a distinct felt color. */
const TABLE_TONES: SnookerTableTone[] = ["green", "blue", "purple", "teal"];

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
  currency: string;
  billingMethod: BillingMethod;
  clubName: string;
};

export default function DashboardPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [data, setData] = useState<Dash | null>(null);
  const [now, setNow] = useState(new Date());
  const [startFor, setStartFor] = useState<{ id: string; name: string } | null>(null);
  const [stopFor, setStopFor] = useState<Dash["tables"][number] | null>(null);
  const [productsFor, setProductsFor] = useState<Dash["tables"][number] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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

  async function load(opts?: { spinner?: boolean; silent?: boolean }) {
    if (opts?.spinner || !data) setLoadingDash(true);
    else if (!opts?.silent) setRefreshing(true);
    try {
      const d = await api<Dash>(`/api/dashboard?preset=today`);
      setData(d);
    } finally {
      setLoadingDash(false);
      setRefreshing(false);
    }
  }

  const hasLiveGames = !!data?.tables.some((tb) => tb.sessionId && tb.startTime);

  // Initial load once; then poll only while games are live (saves Vercel usage).
  // Timer/bill still update every second locally from startTime.
  useEffect(() => {
    void load({ spinner: true });
  }, []);

  useLivePoll(() => load({ silent: true }), {
    intervalMs: 60_000,
    enabled: hasLiveGames,
    runOnMount: false,
    refreshOnVisible: true,
  });

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    const onSync = () => load({ silent: true });
    window.addEventListener("psl-sync", onSync);
    return () => {
      clearInterval(tick);
      window.removeEventListener("psl-sync", onSync);
    };
  }, []);

  function tableCalc(table: Dash["tables"][number]) {
    if (!data || !table.startTime || !table.sessionId) return null;
    const paused = table.sessionStatus === "PAUSED";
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

  const playingCount = data?.tables.filter((tb) => tb.sessionId && tb.startTime).length ?? 0;
  const availableCount = data?.tables.filter((tb) => tb.status === "AVAILABLE").length ?? 0;

  if (loadingDash && !data) {
    return (
      <AppShell>
        <PageShimmer variant="floor" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <SoftRefreshBar show={refreshing} />
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.dashboard.title}</h1>
        <LoadingButton className="btn-gold" onClick={() => setAddPaymentOpen(true)}>
          {t.session.addPayment}
        </LoadingButton>
      </div>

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
              {playingCount}/{data.tables.length}
            </div>
            <div className="snooker-floor-stats__label">{t.dashboard.playing}</div>
          </div>
          <div>
            <div className="snooker-floor-stats__value">{availableCount}</div>
            <div className="snooker-floor-stats__label">{t.dashboard.available}</div>
          </div>
          <div>
            <div className="snooker-floor-stats__value">
              {data.tables.filter((tb) => tb.status === "MAINTENANCE").length}
            </div>
            <div className="snooker-floor-stats__label">{t.dashboard.maintenance}</div>
          </div>
        </div>
      ) : null}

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
        tableName={stopFor?.name}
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
        onDone={() => load({ silent: true })}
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
        onDone={() => load({ silent: true })}
      />
    </AppShell>
  );
}
