"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { ManualSessionModal } from "@/components/session-modals";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";
import { downloadXlsx } from "@/lib/excel";
import { SelectField } from "@/components/select-field";
import { PeriodSelect } from "@/components/period-select";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import type { DatePreset } from "@/lib/dates";
import { useToast } from "@/components/toast";
import { useMe } from "@/hooks/use-me";

type Session = {
  id: string;
  startTime: string;
  endTime?: string | null;
  durationMs: number;
  automaticAmount: number;
  discount?: number;
  discountReason?: string | null;
  finalAmount: number;
  paymentStatus: string;
  customer?: { id: string; name: string } | null;
  table: { id: string; name: string };
};

export default function HistoryPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin, loading: meLoading } = useMe();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currency, setCurrency] = useState("Rs.");
  const [preset, setPreset] = useState<DatePreset>("today");
  const [payment, setPayment] = useState("");
  const [q, setQ] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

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
    setLoading(true);
    try {
      const { from, to } = range();
      const params = new URLSearchParams({ status: "CLOSED", from, to, q, ...(payment ? { payment } : {}) });
      const d = await api<{ sessions: Session[]; currency: string }>(`/api/sessions?${params}`);
      setSessions(d.sessions);
      setCurrency(d.currency);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { if (isAdmin) load(); }, [preset, payment, q, isAdmin]);

  if (!meLoading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;

  if (loading && sessions.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="table" />
      </AppShell>
    );
  }

  async function excel() {
    setExporting(true);
    try {
      await downloadXlsx("session-history.xlsx", [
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
            Discount: s.discount ?? 0,
            DiscountReason: s.discountReason ?? "",
            FinalBill: s.finalAmount,
            Payment: s.paymentStatus,
          })),
        },
      ]);
      toast(t.common.saved);
    } finally {
      setExporting(false);
    }
  }

  return (
    <AppShell>
      <SoftRefreshBar show={loading && sessions.length > 0} />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">{t.nav.sessionHistory}</h1>
        <div className="flex flex-wrap gap-2">
          <LoadingButton className="btn-felt" onClick={() => setManualOpen(true)}>{t.session.addPast}</LoadingButton>
          <LoadingButton className="btn-ghost" onClick={() => window.print()}>{t.reports.exportPdf}</LoadingButton>
          <LoadingButton className="btn-gold" loading={exporting} onClick={excel}>{t.reports.exportExcel}</LoadingButton>
          <LoadingButton
            className="btn-ghost"
            onClick={() => {
              const rows = [
                ["Date", "Table", "Customer", "DurationMs", "AutoBill", "Discount", "DiscountReason", "FinalBill", "Payment"],
                ...sessions.map((s) => [
                  new Date(s.endTime || s.startTime).toISOString(),
                  s.table?.name ?? "",
                  s.customer?.name ?? "Walk-in",
                  String(s.durationMs),
                  String(s.automaticAmount),
                  String(s.discount ?? 0),
                  s.discountReason ?? "",
                  String(s.finalAmount),
                  s.paymentStatus,
                ]),
              ];
              const csv = rows.map((r) => r.join(",")).join("\n");
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
              a.download = "sessions.csv";
              a.click();
            }}
          >
            {t.reports.exportCsv}
          </LoadingButton>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <PeriodSelect
          value={preset}
          onChange={setPreset}
          options={["today", "yesterday", "week", "month"]}
        />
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
              <th>{t.session.discountCol}</th>
              <th>{t.session.discountReasonCol}</th>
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
                <td>{(s.discount ?? 0) > 0 ? money(s.discount ?? 0, currency) : "—"}</td>
                <td className="max-w-[12rem] truncate" title={s.discountReason ?? ""}>
                  {(s.discount ?? 0) > 0 ? (s.discountReason || "—") : "—"}
                </td>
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
