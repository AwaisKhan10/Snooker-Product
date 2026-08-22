"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/shell";
import { MoneyChart } from "@/components/charts";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";
import type { DatePreset } from "@/lib/dates";
import * as XLSX from "xlsx";

type Report = {
  totals: {
    customers: number;
    sessions: number;
    hours: number;
    revenue: number;
    discounts: number;
    pending: number;
    net: number;
    expenses: number;
    profit: number;
    avgDurationMs: number;
    mostUsedTable: string;
    busiestDay: string;
    newCustomers: number;
    returning: number;
  };
  daily: Array<{ date: string; value: number }>;
  tables: Array<{ name: string; sessions: number; hours: number; revenue: number }>;
  peak: Array<{ label: string; count: number; band: string }>;
};

export default function ReportsPage() {
  return (
    <Suspense fallback={<AppShell><p>Loading…</p></AppShell>}>
      <ReportsInner />
    </Suspense>
  );
}

function ReportsInner() {
  const { t } = useI18n();
  const { isAdmin, loading } = useMe();
  const search = useSearchParams();
  const [preset, setPreset] = useState<DatePreset>((search.get("preset") as DatePreset) || "month");
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    const p = search.get("preset") as DatePreset | null;
    if (p) setPreset(p);
  }, [search]);

  async function load() {
    const d = await api<Report>(`/api/reports?preset=${preset}`);
    setReport(d);
  }
  useEffect(() => { if (isAdmin) load(); }, [preset, isAdmin]);

  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;
  const tot = report?.totals;

  function excel() {
    if (!report) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(report.daily), "Daily");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(report.tables), "Tables");
    XLSX.writeFile(wb, `snooker-${preset}-report.xlsx`);
  }

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">{t.nav.reports}</h1>
        <div className="flex gap-2">
          {(["today", "week", "month", "year"] as DatePreset[]).map((p) => (
            <button key={p} className={preset === p ? "btn btn-gold" : "btn btn-ghost"} onClick={() => setPreset(p)}>
              {p}
            </button>
          ))}
          <button className="btn btn-ghost" onClick={() => window.print()}>{t.reports.exportPdf}</button>
          <button className="btn btn-gold" onClick={excel}>{t.reports.exportExcel}</button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
        {[
          [t.reports.totalCustomers, tot?.customers],
          [t.reports.totalSessions, tot?.sessions],
          [t.reports.totalHours, tot ? `${tot.hours.toFixed(1)}h` : "—"],
          [t.reports.totalRevenue, money(tot?.revenue ?? 0)],
          [t.reports.discounts, money(tot?.discounts ?? 0)],
          [t.reports.pending, money(tot?.pending ?? 0)],
          [t.reports.net, money(tot?.net ?? 0)],
          [t.reports.profit, money(tot?.profit ?? 0)],
          [t.reports.expenses, money(tot?.expenses ?? 0)],
          [t.reports.avgDuration, tot ? formatDurationHuman(tot.avgDurationMs) : "—"],
          [t.reports.mostUsed, tot?.mostUsedTable],
          [t.reports.busiest, tot?.busiestDay],
          [t.reports.newCustomers, tot?.newCustomers],
          [t.reports.returning, tot?.returning],
        ].map(([label, value]) => (
          <div key={String(label)} className="kpi">
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{label}</div>
            <div className="text-xl font-bold mt-1">{value as string}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mb-6">
        <div className="kpi">
          <h3 className="mb-3 font-semibold">{t.dashboard.revenueGraph}</h3>
          <MoneyChart data={report?.daily ?? []} />
        </div>
        <div className="kpi">
          <h3 className="mb-3 font-semibold">{t.dashboard.peakHours}</h3>
          <div className="grid gap-2">
            {report?.peak.map((p) => (
              <div key={p.label} className="flex justify-between rounded-xl border px-3 py-2" style={{ borderColor: "var(--line)" }}>
                <span>{p.label}</span>
                <strong>{p.band} · {p.count}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="kpi">
        <h3 className="mb-3 font-semibold">Table usage</h3>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{t.table.table}</th>
                <th>{t.reports.totalSessions}</th>
                <th>{t.reports.totalHours}</th>
                <th>{t.reports.totalRevenue}</th>
              </tr>
            </thead>
            <tbody>
              {report?.tables.map((tb) => (
                <tr key={tb.name}>
                  <td>{tb.name}</td>
                  <td>{tb.sessions}</td>
                  <td>{tb.hours.toFixed(1)}h</td>
                  <td>{money(tb.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
