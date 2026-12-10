"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { endOfDay, format, startOfDay } from "date-fns";
import { AppShell } from "@/components/shell";
import { MoneyChart } from "@/components/charts";
import { SelectField } from "@/components/select-field";
import { PeriodSelect } from "@/components/period-select";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";
import {
  periodBucketKey,
  toDateTimeLocalValue,
  type DatePreset,
  type PeriodMode,
} from "@/lib/dates";
import { downloadXlsx } from "@/lib/excel";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";
import { useToast } from "@/components/toast";

type Report = {
  range?: { from: string | Date; to: string | Date };
  totals: {
    customers: number;
    sessions: number;
    hours: number;
    revenue: number;
    snookerRevenue?: number;
    productRevenue?: number;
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
  periodMode?: PeriodMode;
  byPeriod?: Array<{ key: string; label: string; amount: number; payments: number; sessions: number }>;
  byWeekday?: Array<{ day: string; amount: number; payments: number; sessions: number }>;
  tables: Array<{ name: string; sessions: number; hours: number; revenue: number }>;
  peak: Array<{ label: string; count: number; band: string }>;
  paymentByMethod: Array<{ method: string; amount: number }>;
  payments: Array<{
    id: string;
    amount: number;
    method: string;
    createdAt: string;
    customer?: { name: string } | null;
    table?: { name: string } | null;
    user?: { name: string } | null;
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
  discountRows?: Array<{
    id: string;
    discount: number;
    discountReason?: string | null;
    automaticAmount: number;
    finalAmount: number;
    endTime?: string | null;
    startTime?: string;
    customer?: { name: string } | null;
    table?: { name: string } | null;
  }>;
};

function methodLabel(t: ReturnType<typeof useI18n>["t"], method: string) {
  const key = method.toUpperCase() as PaymentMethod;
  const map: Record<PaymentMethod, string> = {
    CASH: t.payment.cash,
    EASYPAISA: t.payment.easypaisa,
    JAZZCASH: t.payment.jazzcash,
    CARD: t.payment.card,
    BANK: t.payment.bank,
    OTHER: t.payment.other,
  };
  return map[key] ?? method;
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<AppShell><p>Loading…</p></AppShell>}>
      <ReportsInner />
    </Suspense>
  );
}

function ReportsInner() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin, loading } = useMe();
  const search = useSearchParams();
  const [preset, setPreset] = useState<DatePreset>((search.get("preset") as DatePreset) || "today");
  const [fromLocal, setFromLocal] = useState(() => toDateTimeLocalValue(startOfDay(new Date())));
  const [toLocal, setToLocal] = useState(() => toDateTimeLocalValue(new Date()));
  const [report, setReport] = useState<Report | null>(null);
  const [methodFilter, setMethodFilter] = useState("");
  const [q, setQ] = useState("");
  const [loadingReport, setLoadingReport] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [periodFilter, setPeriodFilter] = useState("");

  useEffect(() => {
    const p = search.get("preset") as DatePreset | null;
    if (p) setPreset(p);
  }, [search]);

  async function load(
    activePreset = preset,
    fromVal = fromLocal,
    toVal = toLocal,
  ) {
    setLoadingReport(true);
    try {
      const params = new URLSearchParams({ preset: activePreset });
      if (activePreset === "custom") {
        params.set("from", new Date(fromVal).toISOString());
        params.set("to", new Date(toVal).toISOString());
      }
      const d = await api<Report>(`/api/reports?${params.toString()}`);
      setReport(d);
    } finally {
      setLoadingReport(false);
    }
  }
  useEffect(() => {
    if (!isAdmin) return;
    if (preset === "custom") return;
    load(preset);
  }, [preset, isAdmin]);

  function onPresetChange(next: DatePreset) {
    setPeriodFilter("");
    setPreset(next);
    if (next === "custom") {
      const from = toDateTimeLocalValue(startOfDay(new Date()));
      const to = toDateTimeLocalValue(endOfDay(new Date()));
      setFromLocal(from);
      setToLocal(to);
      load("custom", from, to);
    }
  }

  const periodMode: PeriodMode = report?.periodMode ?? (
    preset === "month" ? "month" : preset === "year" ? "year" : preset === "custom" ? "time" : "weekday"
  );

  const periodTitle =
    periodMode === "month"
      ? t.reports.byMonth
      : periodMode === "year"
        ? t.reports.byYear
        : periodMode === "time"
          ? t.reports.byTime
          : t.reports.byWeekday;

  const periodRows = useMemo(() => {
    if (report?.byPeriod?.length) return report.byPeriod;
    return (report?.byWeekday ?? []).map((d) => ({
      key: d.day,
      label: d.day,
      amount: d.amount,
      payments: d.payments,
      sessions: d.sessions,
    }));
  }, [report]);

  function periodLabel(key: string, fallback?: string) {
    const reports = t.reports as Record<string, string>;
    if (reports[key]) return reports[key];
    return fallback || key;
  }

  const filteredMethods = useMemo(() => {
    const rows = report?.paymentByMethod ?? [];
    const map = new Map(rows.map((r) => [r.method.toUpperCase(), r.amount]));
    // Always show Cash + EasyPaisa (0 PKR if nothing received)
    for (const m of ["CASH", "EASYPAISA"] as const) {
      if (!map.has(m)) map.set(m, 0);
    }
    const merged = [...map.entries()].map(([method, amount]) => ({ method, amount }));
    // Stable order: Cash, EasyPaisa, then others by amount
    const rank = (m: string) => (m === "CASH" ? 0 : m === "EASYPAISA" ? 1 : 2);
    merged.sort((a, b) => rank(a.method) - rank(b.method) || b.amount - a.amount);
    if (!methodFilter) return merged;
    return merged.filter((r) => r.method === methodFilter);
  }, [report, methodFilter]);

  const filteredPayments = useMemo(() => {
    const rows = report?.payments ?? [];
    const needle = q.trim().toLowerCase();
    const rangeFrom = report?.range?.from ? new Date(report.range.from) : new Date(fromLocal);
    const rangeTo = report?.range?.to ? new Date(report.range.to) : new Date(toLocal);
    return rows.filter((r) => {
      if (methodFilter && r.method !== methodFilter) return false;
      if (periodFilter) {
        const created = new Date(r.createdAt);
        const key = periodBucketKey(periodMode, created, rangeFrom, rangeTo);
        if (key !== periodFilter) return false;
      }
      if (!needle) return true;
      const hay = [
        r.customer?.name ?? "walk-in",
        r.table?.name ?? "",
        r.method,
        methodLabel(t, r.method),
        r.user?.name ?? "",
        String(r.amount),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [report, methodFilter, periodFilter, periodMode, fromLocal, toLocal, q, t]);

  const filteredPaymentsTotal = useMemo(
    () => filteredPayments.reduce((s, p) => s + p.amount, 0),
    [filteredPayments],
  );

  const maxPeriodAmount = useMemo(() => {
    const amounts = periodRows.map((d) => d.amount);
    return Math.max(1, ...amounts);
  }, [periodRows]);

  const filteredDebts = useMemo(() => {
    const rows = report?.debts ?? [];
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((d) => {
      const hay = [
        d.customer?.name ?? "walk-in",
        d.table?.name ?? "",
        d.paymentStatus,
        String(d.pendingAmount),
        String(d.finalAmount),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [report, q]);

  const filteredTotal = useMemo(
    () => filteredMethods.reduce((s, r) => s + r.amount, 0),
    [filteredMethods],
  );

  const filteredDiscounts = useMemo(() => {
    const rows = report?.discountRows ?? [];
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((d) => {
      const hay = [
        d.customer?.name ?? "",
        d.table?.name ?? "",
        d.discountReason ?? "",
        String(d.discount),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [report, q]);

  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;
  if (loadingReport && !report) {
    return (
      <AppShell>
        <PageShimmer variant="report" />
      </AppShell>
    );
  }
  const tot = report?.totals;

  async function excel() {
    if (!report) return;
    setExporting(true);
    try {
      await downloadXlsx(`snooker-${preset}-report.xlsx`, [
        { name: "Daily", rows: report.daily },
        {
          name: "ByPeriod",
          rows: periodRows.map((d) => ({
            Period: periodLabel(d.key, d.label),
            Amount: d.amount,
            Payments: d.payments,
            Sessions: d.sessions,
          })),
        },
        { name: "Tables", rows: report.tables },
        { name: "PaymentsByMethod", rows: report.paymentByMethod },
        {
          name: "WhoPaid",
          rows: (report.payments ?? []).map((p) => ({
            Date: format(new Date(p.createdAt), "dd MMM yyyy hh:mm a"),
            Customer: p.customer?.name ?? "Walk-in",
            Table: p.table?.name ?? "",
            Method: p.method,
            Amount: p.amount,
            Staff: p.user?.name ?? "",
          })),
        },
        {
          name: "Debts",
          rows: report.debts.map((d) => ({
            Customer: d.customer?.name ?? "Walk-in",
            Table: d.table?.name ?? "",
            Pending: d.pendingAmount,
            Final: d.finalAmount,
            Paid: d.paidAmount,
            Status: d.paymentStatus,
          })),
        },
        {
          name: "Discounts",
          rows: (report.discountRows ?? []).map((d) => ({
            Date: format(new Date(d.endTime || d.startTime || Date.now()), "dd MMM yyyy hh:mm a"),
            Customer: d.customer?.name ?? "Walk-in",
            Table: d.table?.name ?? "",
            AutoBill: d.automaticAmount,
            Discount: d.discount,
            Reason: d.discountReason ?? "",
            Final: d.finalAmount,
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
      <SoftRefreshBar show={loadingReport && !!report} />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">{t.nav.reports}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input !w-52"
            placeholder={t.common.search}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t.common.search}
          />
          <span className="text-sm" style={{ color: "var(--muted)" }}>{t.reports.period}</span>
          <PeriodSelect
            value={preset}
            onChange={onPresetChange}
            options={["today", "week", "month", "year", "custom"]}
          />
          {loadingReport ? <span className="btn-spinner" style={{ borderColor: "var(--muted)", borderRightColor: "transparent" }} /> : null}
          <LoadingButton className="btn-ghost" onClick={() => window.print()}>{t.reports.exportPdf}</LoadingButton>
          <LoadingButton className="btn-gold" loading={exporting} onClick={excel}>{t.reports.exportExcel}</LoadingButton>
        </div>
      </div>

      {preset === "custom" ? (
        <div className="report-range kpi mb-5">
          <label className="grid gap-1 text-sm">
            <span style={{ color: "var(--muted)" }}>{t.reports.fromTime}</span>
            <input
              className="input"
              type="datetime-local"
              value={fromLocal}
              onChange={(e) => setFromLocal(e.target.value)}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span style={{ color: "var(--muted)" }}>{t.reports.toTime}</span>
            <input
              className="input"
              type="datetime-local"
              value={toLocal}
              onChange={(e) => setToLocal(e.target.value)}
            />
          </label>
          <LoadingButton
            className="btn-gold report-range__apply"
            loading={loadingReport}
            onClick={() => {
              setPeriodFilter("");
              load("custom", fromLocal, toLocal);
            }}
          >
            {t.reports.applyRange}
          </LoadingButton>
        </div>
      ) : null}

      <div className="report-hero mb-5">
        <div>
          <div className="report-hero__label">{t.reports.collectedInRange}</div>
          <div className="report-hero__value">{money(tot?.revenue ?? 0)}</div>
        </div>
        <div>
          <div className="report-hero__label">{t.reports.paymentsInRange}</div>
          <div className="report-hero__value">{report?.payments?.length ?? 0}</div>
        </div>
        <div>
          <div className="report-hero__label">{t.reports.net}</div>
          <div className="report-hero__value">{money(tot?.net ?? 0)}</div>
        </div>
        <div>
          <div className="report-hero__label">{t.reports.profit}</div>
          <div className="report-hero__value">{money(tot?.profit ?? 0)}</div>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
        {[
          [t.reports.totalCustomers, tot?.customers],
          [t.reports.totalSessions, tot?.sessions],
          [t.reports.totalHours, tot ? `${tot.hours.toFixed(1)}h` : "—"],
          [t.reports.totalRevenue, money(tot?.revenue ?? 0)],
          [t.reports.snookerRevenue, money(tot?.snookerRevenue ?? 0)],
          [t.reports.productRevenue, money(tot?.productRevenue ?? 0)],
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
          <div key={String(label)} className="kpi report-kpi">
            <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>{label}</div>
            <div className="text-xl font-bold mt-1">{value as string}</div>
          </div>
        ))}
      </div>

      <div className="kpi mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h3 className="font-semibold">{periodTitle}</h3>
          {periodFilter ? (
            <button type="button" className="btn btn-ghost !min-h-8 text-xs" onClick={() => setPeriodFilter("")}>
              {t.common.close} · {periodLabel(periodFilter, periodRows.find((r) => r.key === periodFilter)?.label)}
            </button>
          ) : null}
        </div>
        <div
          className={
            periodMode === "month"
              ? "weekday-grid weekday-grid--months"
              : periodMode === "year"
                ? "weekday-grid weekday-grid--years"
                : periodMode === "time"
                  ? "weekday-grid weekday-grid--time"
                  : "weekday-grid"
          }
        >
          {periodRows.map((row) => {
            const active = periodFilter === row.key;
            const height = Math.max(8, Math.round((row.amount / maxPeriodAmount) * 100));
            return (
              <button
                key={row.key}
                type="button"
                className={`weekday-card${active ? " weekday-card--active" : ""}`}
                onClick={() => setPeriodFilter(active ? "" : row.key)}
              >
                <div className="weekday-card__bar" style={{ height: `${height}%` }} />
                <div className="weekday-card__day">{periodLabel(row.key, row.label)}</div>
                <div className="weekday-card__amount">{money(row.amount)}</div>
                <div className="weekday-card__meta">
                  {row.payments} · {row.sessions} {t.reports.totalSessions.toLowerCase()}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="kpi mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h3 className="font-semibold">{t.payment.byMethod}</h3>
          <SelectField autoWidth className="!w-44" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
            <option value="">{t.payment.allMethods}</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{methodLabel(t, m)}</option>
            ))}
          </SelectField>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 mb-3">
          {filteredMethods.map((row) => (
            <div key={row.method} className="rounded-xl border px-3 py-3" style={{ borderColor: "var(--line)" }}>
              <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{methodLabel(t, row.method)}</div>
              <div className="text-xl font-bold mt-1">{money(row.amount)}</div>
            </div>
          ))}
          {filteredMethods.length === 0 && (
            <div style={{ color: "var(--muted)" }}>—</div>
          )}
        </div>
        <div className="text-sm font-semibold mb-4">
          {methodFilter ? methodLabel(t, methodFilter) : t.payment.allMethods}: {money(filteredTotal)}
          {periodFilter
            ? ` · ${periodLabel(periodFilter, periodRows.find((r) => r.key === periodFilter)?.label)}: ${money(filteredPaymentsTotal)}`
            : ""}
        </div>

        <h3 className="font-semibold mb-3">{t.payment.whoPaid}</h3>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>{t.table.customer}</th>
                <th>{t.table.table}</th>
                <th>{t.payment.method}</th>
                <th>{t.expense.amount}</th>
                <th>Staff</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.map((p) => (
                <tr key={p.id}>
                  <td>{format(new Date(p.createdAt), "dd MMM hh:mm a")}</td>
                  <td>{p.customer?.name ?? "Walk-in"}</td>
                  <td>{p.table?.name ?? "—"}</td>
                  <td>{methodLabel(t, p.method)}</td>
                  <td>{money(p.amount)}</td>
                  <td>{p.user?.name ?? "—"}</td>
                </tr>
              ))}
              {filteredPayments.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ color: "var(--muted)" }}>{t.common.noData}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="kpi mb-6">
        <h3 className="mb-3 font-semibold">{t.reports.discountList}</h3>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>{t.table.customer}</th>
                <th>{t.table.table}</th>
                <th>{t.session.autoBill}</th>
                <th>{t.session.discountCol}</th>
                <th>{t.session.discountReasonCol}</th>
                <th>{t.session.final}</th>
              </tr>
            </thead>
            <tbody>
              {filteredDiscounts.map((d) => (
                <tr key={d.id}>
                  <td>{format(new Date(d.endTime || d.startTime || Date.now()), "dd MMM hh:mm a")}</td>
                  <td>{d.customer?.name ?? "Walk-in"}</td>
                  <td>{d.table?.name ?? "—"}</td>
                  <td>{money(d.automaticAmount)}</td>
                  <td>{money(d.discount)}</td>
                  <td className="max-w-[14rem] truncate" title={d.discountReason ?? ""}>
                    {d.discountReason || "—"}
                  </td>
                  <td>{money(d.finalAmount)}</td>
                </tr>
              ))}
              {filteredDiscounts.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ color: "var(--muted)" }}>{q.trim() ? t.common.noData : "—"}</td>
                </tr>
              )}
            </tbody>
          </table>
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
                <th>{t.session.final}</th>
                <th>{t.session.paid}</th>
                <th>{t.session.remaining}</th>
                <th>{t.session.paymentStatus}</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredDebts.map((d) => (
                <tr key={d.id}>
                  <td>{d.customer?.name ?? "Walk-in"}</td>
                  <td>{d.table?.name ?? "—"}</td>
                  <td>{money(d.finalAmount)}</td>
                  <td>{money(d.paidAmount)}</td>
                  <td>{money(d.pendingAmount)}</td>
                  <td>{d.paymentStatus}</td>
                  <td>{d.endTime ? format(new Date(d.endTime), "dd MMM hh:mm a") : "—"}</td>
                </tr>
              ))}
              {filteredDebts.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ color: "var(--muted)" }}>{q.trim() ? t.common.noData : "—"}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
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
