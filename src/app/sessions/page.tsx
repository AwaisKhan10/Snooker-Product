"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { StopModal } from "@/components/session-modals";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { calculateBill, formatDuration, type BillingMethod } from "@/lib/billing";
import { money } from "@/lib/format";

type Session = {
  id: string;
  startTime: string;
  hourlyRate: number;
  status: string;
  customer?: { name: string } | null;
  table: { name: string };
  sales: Array<{ total: number }>;
};

export default function ActiveSessionsPage() {
  const { t } = useI18n();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [method, setMethod] = useState<BillingMethod>("PER_MINUTE");
  const [currency, setCurrency] = useState("Rs.");
  const [now, setNow] = useState(new Date());
  const [stop, setStop] = useState<Session | null>(null);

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

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.nav.activeSessions}</h1>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>{t.table.table}</th>
              <th>{t.table.customer}</th>
              <th>{t.table.startTime}</th>
              <th>{t.table.duration}</th>
              <th>{t.table.currentBill}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => {
              const calc = calculateBill(new Date(s.startTime), now, s.hourlyRate, method);
              const extras = s.sales.reduce((a, x) => a + x.total, 0);
              return (
                <tr key={s.id}>
                  <td>{s.table.name}</td>
                  <td>{s.customer?.name ?? t.session.walkIn}</td>
                  <td>{format(new Date(s.startTime), "hh:mm a")}</td>
                  <td className="font-mono">{formatDuration(calc.durationMs)}</td>
                  <td>{money(calc.automaticAmount + extras, currency)}</td>
                  <td><button className="btn btn-danger" onClick={() => setStop(s)}>{t.table.stop}</button></td>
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
    </AppShell>
  );
}
