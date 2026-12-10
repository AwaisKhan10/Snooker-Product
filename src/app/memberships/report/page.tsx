"use client";

import { useEffect, useState } from "react";
import { endOfDay, format, startOfDay } from "date-fns";
import { AppShell } from "@/components/shell";
import { PeriodSelect } from "@/components/period-select";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { toDateTimeLocalValue, type DatePreset, type WeekdayKey } from "@/lib/dates";
import { type PaymentMethod } from "@/lib/payments";

type Report = {
  totals: {
    games: number;
    retail: number;
    revenue: number;
    expenses: number;
    profit: number;
    payments: number;
    checkIns: number;
  };
  byWeekday: Array<{ day: WeekdayKey; amount: number; payments: number; checkIns: number }>;
  byHour: Array<{ hour: number; amount: number; count: number }>;
  payments: Array<{
    id: string;
    amount: number;
    method: string;
    createdAt: string;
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

export default function MembershipReportPage() {
  const { t } = useI18n();
  const { isAdmin, loading } = useMe();
  const [preset, setPreset] = useState<DatePreset>("today");
  const [fromLocal, setFromLocal] = useState(() => toDateTimeLocalValue(startOfDay(new Date())));
  const [toLocal, setToLocal] = useState(() => toDateTimeLocalValue(endOfDay(new Date())));
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(true);
  const [weekdayFilter, setWeekdayFilter] = useState<WeekdayKey | "">("");

  async function load(
    active: DatePreset = preset,
    fromVal = fromLocal,
    toVal = toLocal,
  ) {
    setBusy(true);
    try {
      const params = new URLSearchParams({ preset: active });
      if (active === "custom") {
        params.set("from", new Date(fromVal).toISOString());
        params.set("to", new Date(toVal).toISOString());
      }
      const d = await api<Report>(`/api/memberships/report?${params}`);
      setReport(d);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!isAdmin) return;
    if (preset === "custom") return;
    load(preset);
  }, [preset, isAdmin]);

  if (!loading && !isAdmin) {
    return <AppShell><p>Admin only</p></AppShell>;
  }

  if (busy && !report) {
    return (
      <AppShell>
        <PageShimmer variant="report" />
      </AppShell>
    );
  }

  const tot = report?.totals;
  const payments = (report?.payments ?? []).filter((p) => {
    if (!weekdayFilter) return true;
    const day = new Date(p.createdAt).getDay();
    const monFirst = day === 0 ? 6 : day - 1;
    const keys: WeekdayKey[] = [
      "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    ];
    return keys[monFirst] === weekdayFilter;
  });
  const maxWeek = Math.max(1, ...(report?.byWeekday ?? []).map((d) => d.amount));

  return (
    <AppShell>
      <SoftRefreshBar show={busy && !!report} />
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">
          {t.membership.report}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodSelect
            value={preset}
            onChange={(next) => {
              setWeekdayFilter("");
              setPreset(next);
              if (next === "custom") {
                const from = toDateTimeLocalValue(startOfDay(new Date()));
                const to = toDateTimeLocalValue(endOfDay(new Date()));
                setFromLocal(from);
                setToLocal(to);
                load("custom", from, to);
              }
            }}
            options={["today", "week", "month", "year", "custom"]}
          />
          {busy ? <span className="btn-spinner" style={{ borderColor: "var(--muted)", borderRightColor: "transparent" }} /> : null}
        </div>
      </div>

      {preset === "custom" ? (
        <div className="report-range kpi mb-5">
          <label className="grid gap-1 text-sm">
            <span style={{ color: "var(--muted)" }}>{t.reports.fromTime}</span>
            <input className="input" type="datetime-local" value={fromLocal} onChange={(e) => setFromLocal(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">
            <span style={{ color: "var(--muted)" }}>{t.reports.toTime}</span>
            <input className="input" type="datetime-local" value={toLocal} onChange={(e) => setToLocal(e.target.value)} />
          </label>
          <LoadingButton className="btn-gold report-range__apply" loading={busy} onClick={() => load("custom", fromLocal, toLocal)}>
            {t.reports.applyRange}
          </LoadingButton>
        </div>
      ) : null}

      <div className="report-hero mb-5">
        <div>
          <div className="report-hero__label">{t.membership.gamesReceived}</div>
          <div className="report-hero__value text-[#22c55e]">{money(tot?.games ?? 0)}</div>
        </div>
        <div>
          <div className="report-hero__label">{t.membership.retailReceived}</div>
          <div className="report-hero__value">{money(tot?.retail ?? 0)}</div>
        </div>
        <div>
          <div className="report-hero__label">{t.reports.expenses}</div>
          <div className="report-hero__value text-[#ff7b8a]">{money(tot?.expenses ?? 0)}</div>
        </div>
        <div>
          <div className="report-hero__label">{t.reports.profit}</div>
          <div className="report-hero__value text-[#22c55e]">{money(tot?.profit ?? 0)}</div>
        </div>
      </div>

      <div className="kpi mb-5">
        <h3 className="font-semibold mb-3">{t.reports.byWeekday}</h3>
        <div className="weekday-grid">
          {(report?.byWeekday ?? []).map((row) => {
            const active = weekdayFilter === row.day;
            const height = Math.max(8, Math.round((row.amount / maxWeek) * 100));
            return (
              <button
                key={row.day}
                type="button"
                className={`weekday-card${active ? " weekday-card--active" : ""}`}
                onClick={() => setWeekdayFilter(active ? "" : row.day)}
              >
                <div className="weekday-card__bar" style={{ height: `${height}%` }} />
                <div className="weekday-card__day">{t.reports[row.day]}</div>
                <div className="weekday-card__amount">{money(row.amount)}</div>
                <div className="weekday-card__meta">
                  {row.payments} pay · {row.checkIns} in
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="kpi mb-5">
        <h3 className="font-semibold mb-3">By hour</h3>
        <div className="grid grid-cols-4 sm:grid-cols-6 xl:grid-cols-12 gap-2">
          {(report?.byHour ?? []).filter((h) => h.count > 0 || h.hour >= 10).map((h) => (
            <div key={h.hour} className="rounded-xl border px-2 py-2 text-center" style={{ borderColor: "var(--line)" }}>
              <div className="text-[10px] uppercase" style={{ color: "var(--muted)" }}>
                {String(h.hour).padStart(2, "0")}:00
              </div>
              <div className="text-sm font-bold">{money(h.amount)}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="kpi">
        <h3 className="font-semibold mb-3">{t.payment.whoPaid}</h3>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Date / Time</th>
                <th>{t.table.customer}</th>
                <th>{t.table.table}</th>
                <th>{t.payment.method}</th>
                <th>{t.expense.amount}</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{format(new Date(p.createdAt), "dd MMM yyyy hh:mm a")}</td>
                  <td>{p.customer?.name ?? "Walk-in"}</td>
                  <td>{p.table?.name ?? "—"}</td>
                  <td>{methodLabel(t, p.method)}</td>
                  <td>{money(p.amount)}</td>
                </tr>
              ))}
              {payments.length === 0 ? (
                <tr><td colSpan={5} style={{ color: "var(--muted)" }}>{t.common.noData}</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
