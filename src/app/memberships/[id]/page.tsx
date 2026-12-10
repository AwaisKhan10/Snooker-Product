"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { Download } from "lucide-react";
import { AppShell } from "@/components/shell";
import { MembershipCard, type MemberCardData } from "@/components/membership-card";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { formatDurationHuman } from "@/lib/billing";

type Detail = {
  member: MemberCardData;
  stats: {
    totalSessions: number;
    totalMs: number;
    totalSpent: number;
    pending: number;
    lastVisit: string | null;
    checkIns: number;
    avgPerVisit: number;
    gameSpend: number;
    retailSpend: number;
  };
  sessions: Array<{
    id: string;
    startTime: string;
    endTime?: string | null;
    durationMs: number;
    finalAmount: number;
    paidAmount: number;
    table?: { name: string };
  }>;
  checkIns: Array<{ id: string; at: string }>;
  monthlySpend: Array<{ month: string; sessions: number; retail: number; total: number }>;
  byWeekday: Array<{ day: string; visits: number }>;
};

export default function MemberDetailPage() {
  const { t } = useI18n();
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!params?.id) return;
    api<Detail>(`/api/memberships/${params.id}`)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : t.common.failed));
  }, [params?.id, t.common.failed]);

  if (error) {
    return (
      <AppShell>
        <p className="text-[#c8102e]">{error}</p>
        <Link href="/memberships" className="underline text-sm">{t.membership.title}</Link>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell>
        <PageShimmer variant="cards" />
      </AppShell>
    );
  }

  const { member, stats } = data;
  const weekdayLabel = (day: string) =>
    (t.reports as Record<string, string>)[day] ?? day;

  return (
    <AppShell>
      <div className="page-head flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">
          {member.name}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link className="btn btn-ghost" href="/memberships">{t.membership.title}</Link>
          <LoadingButton className="btn-gold" onClick={() => window.print()}>
            <Download size={16} /> {t.membership.downloadCard}
          </LoadingButton>
        </div>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,420px)_1fr] gap-5 items-start">
        <MembershipCard member={member} />

        <div className="no-print grid gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              [t.membership.totalVisits, stats.totalSessions + stats.checkIns],
              [t.membership.lifetimeSpend, money(stats.totalSpent)],
              [t.membership.avgVisit, money(stats.avgPerVisit)],
              [
                t.customer.lastVisit,
                stats.lastVisit ? format(new Date(stats.lastVisit), "dd MMM yyyy") : "—",
              ],
              [t.customer.pending, money(stats.pending)],
            ].map(([label, value]) => (
              <div key={String(label)} className="kpi">
                <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{label}</div>
                <div className="text-xl font-bold mt-1">{value}</div>
              </div>
            ))}
          </div>

          <div className="kpi">
            <h3 className="font-semibold mb-3">{t.reports.byWeekday}</h3>
            <div className="weekday-grid">
              {data.byWeekday.map((row) => (
                <div key={row.day} className="weekday-card !min-h-[88px]">
                  <div className="weekday-card__day">{weekdayLabel(row.day)}</div>
                  <div className="weekday-card__amount">{row.visits}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="kpi">
            <h3 className="font-semibold mb-3">{t.nav.sessionHistory}</h3>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t.table.table}</th>
                    <th>{t.table.duration}</th>
                    <th>{t.session.final}</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sessions.map((s) => (
                    <tr key={s.id}>
                      <td>{s.table?.name ?? "—"}</td>
                      <td>{formatDurationHuman(s.durationMs)}</td>
                      <td>{money(s.finalAmount)}</td>
                      <td>{format(new Date(s.endTime || s.startTime), "dd MMM hh:mm a")}</td>
                    </tr>
                  ))}
                  {data.sessions.length === 0 ? (
                    <tr><td colSpan={4} style={{ color: "var(--muted)" }}>—</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
