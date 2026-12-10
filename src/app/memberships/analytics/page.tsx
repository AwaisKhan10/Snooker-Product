"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/shell";
import { PeriodSelect } from "@/components/period-select";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import type { DatePreset, WeekdayKey } from "@/lib/dates";

type Analytics = {
  kpis: {
    activeMembers: number;
    newThisMonth: number;
    visitedToday: number;
    atRisk: number;
    membersWithSpend: number;
  };
  topBySpend: Array<{
    member: { id: string; name: string; phone?: string | null; membershipPlan?: string | null };
    stats: { totalSpent: number; totalSessions: number; gameSpend: number; retailSpend: number; lastVisit: string | null };
  }>;
  atRisk: Array<{
    member: { id: string; name: string; phone?: string | null; membershipPlan?: string | null };
    never: boolean;
  }>;
  byWeekday: Array<{ day: WeekdayKey; checkIns: number; amount: number }>;
};

export default function MembershipAnalyticsPage() {
  const { t } = useI18n();
  const { isAdmin, loading } = useMe();
  const [preset, setPreset] = useState<DatePreset>("month");
  const [data, setData] = useState<Analytics | null>(null);
  const [pageLoading, setPageLoading] = useState(true);

  useEffect(() => {
    if (!isAdmin) return;
    setPageLoading(true);
    api<Analytics>(`/api/memberships/analytics?preset=${preset}`)
      .then(setData)
      .finally(() => setPageLoading(false));
  }, [preset, isAdmin]);

  if (!loading && !isAdmin) {
    return <AppShell><p>Admin only</p></AppShell>;
  }

  if ((loading || pageLoading) && !data) {
    return (
      <AppShell>
        <PageShimmer variant="report" />
      </AppShell>
    );
  }

  const weekdayLabel = (day: WeekdayKey) => t.reports[day];

  return (
    <AppShell>
      <SoftRefreshBar show={pageLoading && !!data} />
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">
          {t.membership.analytics}
        </h1>
        <PeriodSelect value={preset} onChange={setPreset} options={["today", "week", "month", "year"]} />
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3 mb-5">
        {[
          [t.membership.activeMembers, data?.kpis.activeMembers ?? 0, "text-[#22c55e]"],
          [t.membership.newThisMonth, data?.kpis.newThisMonth ?? 0, ""],
          [t.membership.visitedToday, data?.kpis.visitedToday ?? 0, ""],
          [t.membership.atRisk, data?.kpis.atRisk ?? 0, "text-[#f59e0b]"],
          [t.membership.topSpend, data?.kpis.membersWithSpend ?? 0, ""],
        ].map(([label, value, color]) => (
          <div key={String(label)} className="kpi">
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{label}</div>
            <div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="kpi mb-5">
        <h3 className="font-semibold mb-3">{t.reports.byWeekday}</h3>
        <div className="weekday-grid">
          {(data?.byWeekday ?? []).map((row) => (
            <div key={row.day} className="weekday-card">
              <div className="weekday-card__day">{weekdayLabel(row.day)}</div>
              <div className="weekday-card__amount">{money(row.amount)}</div>
              <div className="weekday-card__meta">{row.checkIns} check-ins</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="kpi">
          <h3 className="font-semibold mb-3">{t.membership.topSpend}</h3>
          <div className="grid gap-2">
            {(data?.topBySpend ?? []).map((row, i) => (
              <Link
                key={row.member.id}
                href={`/memberships/${row.member.id}`}
                className="member-rank-row"
              >
                <span className="member-rank">{i + 1}</span>
                <div className="min-w-0">
                  <div className="font-semibold truncate">{row.member.name}</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    {row.stats.totalSessions} sessions · {row.member.phone || "—"}
                  </div>
                </div>
                <div className="text-end">
                  <div className="font-bold text-[#22c55e]">{money(row.stats.totalSpent)}</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    game {money(row.stats.gameSpend)} · retail {money(row.stats.retailSpend)}
                  </div>
                </div>
              </Link>
            ))}
            {(data?.topBySpend?.length ?? 0) === 0 ? (
              <div style={{ color: "var(--muted)" }}>—</div>
            ) : null}
          </div>
        </div>

        <div className="kpi">
          <h3 className="font-semibold mb-3">{t.membership.atRisk}</h3>
          <div className="grid gap-2">
            {(data?.atRisk ?? []).map((row) => (
              <Link
                key={row.member.id}
                href={`/memberships/${row.member.id}`}
                className="member-rank-row"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{row.member.name}</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    {row.member.membershipPlan || t.membership.none} · {row.member.phone || "—"}
                  </div>
                </div>
                <div className="text-sm font-semibold text-[#ff7b8a]">
                  {row.never ? "Never visited" : "30+ days"}
                </div>
              </Link>
            ))}
            {(data?.atRisk?.length ?? 0) === 0 ? (
              <div style={{ color: "var(--muted)" }}>—</div>
            ) : null}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
