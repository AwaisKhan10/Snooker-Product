"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { StopModal } from "@/components/session-modals";
import { SessionProductsModal } from "@/components/session-products-modal";
import { LoadingButton } from "@/components/loading-button";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { useLivePoll } from "@/hooks/use-live-poll";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import { api } from "@/lib/client-api";
import { calculateBill, formatDuration, type BillingMethod } from "@/lib/billing";
import { money } from "@/lib/format";

type Session = {
  id: string;
  startTime: string;
  hourlyRate: number;
  status: string;
  pausedAt?: string | null;
  pausedMs?: number;
  customer?: { name: string } | null;
  table: { name: string };
  sales: Array<{ total: number }>;
};

export default function ActiveSessionsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [method, setMethod] = useState<BillingMethod>("PER_MINUTE");
  const [currency, setCurrency] = useState("Rs.");
  const [now, setNow] = useState(new Date());
  const [stop, setStop] = useState<Session | null>(null);
  const [productsFor, setProductsFor] = useState<Session | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadSessions(opts?: { silent?: boolean }) {
    if (!opts?.silent) {
      if (sessions.length) setRefreshing(true);
      else setLoading(true);
    }
    try {
      const d = await api<{ sessions: Session[]; currency: string }>("/api/sessions?status=ACTIVE");
      setSessions(d.sessions);
      setCurrency(d.currency);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useLivePoll(() => loadSessions({ silent: true }), {
    intervalMs: 60_000,
    enabled: sessions.length > 0,
    runOnMount: true,
    refreshOnVisible: true,
  });

  useEffect(() => {
    void api<{ settings: { billingMethod: BillingMethod } }>("/api/settings").then((s) => {
      setMethod(s.settings.billingMethod);
    });
    const b = setInterval(() => setNow(new Date()), 1000);
    return () => { clearInterval(b); };
  }, []);

  async function pause(session: Session) {
    setBusyId(session.id);
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ action: "pause", sessionId: session.id }),
      });
      toast(t.session.pausedSnack);
      await loadSessions();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyId(null);
    }
  }

  async function resume(session: Session) {
    setBusyId(session.id);
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ action: "resume", sessionId: session.id }),
      });
      toast(t.session.resumedSnack);
      await loadSessions();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyId(null);
    }
  }

  if (loading && sessions.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="cards" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <SoftRefreshBar show={refreshing} />
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.nav.activeSessions}</h1>
        <div className="text-sm" style={{ color: "var(--muted)" }}>
          {sessions.length} {t.table.playing.toLowerCase()}
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="kpi text-center py-12" style={{ color: "var(--muted)" }}>
          {t.common.noData}
        </div>
      ) : (
        <div className="session-live-grid">
          {sessions.map((s) => {
            const paused = s.status === "PAUSED";
            const calc = calculateBill(
              new Date(s.startTime),
              now,
              s.hourlyRate,
              method,
              s.pausedMs ?? 0,
              paused && s.pausedAt ? new Date(s.pausedAt) : null,
            );
            const extras = s.sales.reduce((a, x) => a + x.total, 0);
            const busy = busyId === s.id;
            return (
              <article key={s.id} className={`session-live-card${paused ? " session-live-card--paused" : ""}`}>
                <div className="session-live-card__top">
                  <div>
                    <div className="session-live-card__table">{s.table.name}</div>
                    <div className="session-live-card__customer">
                      {s.customer?.name ?? t.session.walkIn}
                    </div>
                  </div>
                  <span className={`snooker-badge${paused ? "" : " snooker-badge--live"}`}>
                    {!paused ? <span className="snooker-badge__dot" /> : null}
                    {paused ? t.table.paused : t.table.inPlay}
                  </span>
                </div>

                <div className="session-live-card__timer">{formatDuration(calc.durationMs)}</div>
                <div className="session-live-card__meta">
                  <span>{t.table.startTime}: {format(new Date(s.startTime), "hh:mm a")}</span>
                  <span className="session-live-card__bill">
                    {money(calc.automaticAmount + extras, currency)}
                  </span>
                </div>

                <div className="session-live-card__actions">
                  <LoadingButton className="btn-felt" onClick={() => setProductsFor(s)}>
                    {t.session.addProducts}
                  </LoadingButton>
                  {paused ? (
                    <LoadingButton className="btn-felt" loading={busy} onClick={() => resume(s)}>
                      {t.table.resume}
                    </LoadingButton>
                  ) : (
                    <LoadingButton className="btn-ghost" loading={busy} onClick={() => pause(s)}>
                      {t.table.stop}
                    </LoadingButton>
                  )}
                  <button type="button" className="btn-end-game" onClick={() => setStop(s)}>
                    {t.table.endGame}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <StopModal
        open={!!stop}
        session={stop}
        method={method}
        currency={currency}
        tableName={stop?.table.name}
        onClose={() => setStop(null)}
        onDone={() => loadSessions()}
      />
      <SessionProductsModal
        open={!!productsFor}
        sessionId={productsFor?.id ?? ""}
        tableName={productsFor?.table.name ?? ""}
        customerName={productsFor?.customer?.name}
        currency={currency}
        onClose={() => setProductsFor(null)}
        onDone={() => loadSessions()}
      />
    </AppShell>
  );
}
