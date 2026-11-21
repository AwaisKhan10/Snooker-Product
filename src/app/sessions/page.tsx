"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { StopModal } from "@/components/session-modals";
import { SessionProductsModal } from "@/components/session-products-modal";
import { LoadingButton } from "@/components/loading-button";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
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

  async function load() {
    const d = await api<{ sessions: Session[]; currency: string }>("/api/sessions?status=ACTIVE");
    setSessions(d.sessions);
    setCurrency(d.currency);
    const s = await api<{ settings: { billingMethod: BillingMethod } }>("/api/settings");
    setMethod(s.settings.billingMethod);
  }
  useEffect(() => {
    load();
    const a = setInterval(load, 5000);
    const b = setInterval(() => setNow(new Date()), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);

  async function pause(session: Session) {
    setBusyId(session.id);
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ action: "pause", sessionId: session.id }),
      });
      toast(t.session.pausedSnack);
      await load();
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
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl mb-5">{t.nav.activeSessions}</h1>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>{t.table.table}</th>
              <th>{t.table.customer}</th>
              <th>{t.table.status}</th>
              <th>{t.table.startTime}</th>
              <th>{t.table.duration}</th>
              <th>{t.table.currentBill}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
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
              return (
                <tr key={s.id}>
                  <td>{s.table.name}</td>
                  <td>{s.customer?.name ?? t.session.walkIn}</td>
                  <td>{paused ? t.table.paused : t.table.playing}</td>
                  <td>{format(new Date(s.startTime), "hh:mm a")}</td>
                  <td className="font-mono">{formatDuration(calc.durationMs)}</td>
                  <td>{money(calc.automaticAmount + extras, currency)}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <LoadingButton className="btn-felt" onClick={() => setProductsFor(s)}>
                        {t.session.addProducts}
                      </LoadingButton>
                      {paused ? (
                        <LoadingButton className="btn-felt" loading={busyId === s.id} onClick={() => resume(s)}>
                          {t.table.resume}
                        </LoadingButton>
                      ) : (
                        <LoadingButton className="btn-danger" loading={busyId === s.id} onClick={() => pause(s)}>
                          {t.table.stop}
                        </LoadingButton>
                      )}
                      <LoadingButton className="btn-gold" onClick={() => setStop(s)}>{t.table.closeBill}</LoadingButton>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <StopModal
        open={!!stop}
        session={stop}
        method={method}
        currency={currency}
        onClose={() => setStop(null)}
        onDone={load}
      />
      <SessionProductsModal
        open={!!productsFor}
        sessionId={productsFor?.id ?? ""}
        tableName={productsFor?.table.name ?? ""}
        customerName={productsFor?.customer?.name}
        currency={currency}
        onClose={() => setProductsFor(null)}
        onDone={load}
      />
    </AppShell>
  );
}
