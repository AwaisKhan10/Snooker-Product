"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { ManualSessionModal } from "@/components/session-modals";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { downloadDemoCsv } from "@/lib/demo-store";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";
import { downloadXlsx } from "@/lib/excel";
import { SelectField } from "@/components/select-field";

type Session = {
  id: string;
  startTime: string;
  endTime?: string | null;
  durationMs: number;
  automaticAmount: number;
  finalAmount: number;
  paymentStatus: string;
  customer?: { id: string; name: string } | null;
  table: { id: string; name: string };
};

export default function HistoryPage() {
  const { t } = useI18n();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currency, setCurrency] = useState("Rs.");
  const [preset, setPreset] = useState("today");
  const [payment, setPayment] = useState("");
  const [q, setQ] = useState("");
  const [manualOpen, setManualOpen] = useState(false);

  function range() {
    const now = new Date();
    const start = new Date(now);
    if (preset === "today") start.setHours(0, 0, 0, 0);
    if (preset === "yesterday") {
      start.setDate(start.getDate() - 1);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setHours(23, 59, 59, 999);
      return { from: start.toISOString(), to: end.toISOString() };
    }
    if (preset === "week") start.setDate(start.getDate() - 7);
    if (preset === "month") start.setDate(1);
    start.setHours(0, 0, 0, 0);
    return { from: start.toISOString(), to: now.toISOString() };
  }

  async function load() {
    const { from, to } = range();
    const params = new URLSearchParams({ status: "CLOSED", from, to, q, ...(payment ? { payment } : {}) });
    const d = await api<{ sessions: Session[]; currency: string }>(`/api/sessions?${params}`);
    setSessions(d.sessions);
    setCurrency(d.currency);
  }
  useEffect(() => { load(); }, [preset, payment, q]);

  function excel() {
    void downloadXlsx("session-history.xlsx", [
      {
        name: "Sessions",
        rows: sessions.map((s) => ({
          Date: format(new Date(s.endTime || s.startTime), "dd MMM yyyy"),
          Table: s.table.name,
          Customer: s.customer?.name ?? "Walk-in",
          Start: format(new Date(s.startTime), "hh:mm a"),
          End: s.endTime ? format(new Date(s.endTime), "hh:mm a") : "",
          Duration: formatDurationHuman(s.durationMs),
          AutoBill: s.automaticAmount,
          FinalBill: s.finalAmount,
          Payment: s.paymentStatus,
        })),
      },
    ]);
  }

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">{t.nav.sessionHistory}</h1>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-felt" onClick={() => setManualOpen(true)}>{t.session.addPast}</button>
          <button className="btn btn-ghost" onClick={() => window.print()}>{t.reports.exportPdf}</button>
          <button className="btn btn-gold" onClick={excel}>{t.reports.exportExcel}</button>
          <button type="button" className="btn btn-ghost" onClick={downloadDemoCsv}>{t.reports.exportCsv}</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        {(["today", "yesterday", "week", "month"] as const).map((p) => (
          <button key={p} className={preset === p ? "btn btn-gold" : "btn btn-ghost"} onClick={() => setPreset(p)}>
            {p === "today" ? t.reports.today : p === "yesterday" ? t.reports.yesterday : p === "week" ? t.reports.thisWeek : t.reports.thisMonth}
          </button>
        ))}
        <input className="input !w-48" placeholder={t.common.search} value={q} onChange={(e) => setQ(e.target.value)} />
        <SelectField autoWidth className="!w-40" value={payment} onChange={(e) => setPayment(e.target.value)}>
          <option value="">{t.session.paymentStatus}</option>
          <option value="PAID">{t.payment.paid}</option>
          <option value="UNPAID">{t.payment.unpaid}</option>
          <option value="PARTIAL">{t.payment.partial}</option>
          <option value="DISCOUNTED">{t.payment.discounted}</option>
        </SelectField>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Date</th>
              <th>{t.table.table}</th>
              <th>{t.table.customer}</th>
              <th>Start</th>
              <th>End</th>
              <th>{t.table.duration}</th>
              <th>{t.session.autoBill}</th>
              <th>{t.session.final}</th>
              <th>{t.session.paymentStatus}</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id}>
                <td>{format(new Date(s.endTime || s.startTime), "dd MMM")}</td>
                <td>{s.table.name}</td>
                <td>{s.customer?.name ?? "Walk-in"}</td>
                <td>{format(new Date(s.startTime), "hh:mm a")}</td>
                <td>{s.endTime ? format(new Date(s.endTime), "hh:mm a") : "—"}</td>
                <td>{formatDurationHuman(s.durationMs)}</td>
                <td>{money(s.automaticAmount, currency)}</td>
                <td>{money(s.finalAmount, currency)}</td>
                <td>{s.paymentStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ManualSessionModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onDone={load}
      />
    </AppShell>
  );
}
