"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { PageShimmer } from "@/components/shimmer";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";

type Stats = {
  totalSessions: number;
  totalMs: number;
  totalSpent: number;
  pending: number;
  lastVisit: string | null;
};

type Customer = {
  id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
  stats: Stats;
};

type GameRow = {
  id: string;
  startTime: string;
  endTime?: string | null;
  durationMs: number;
  finalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paymentStatus: string;
  debtBucket?: string;
  table?: { name: string } | null;
  sales?: Array<{ total: number; product?: { name: string } | null }>;
};

export default function CustomerDetailPage() {
  const { t } = useI18n();
  const params = useParams();
  const id = String(params.id || "");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [sessions, setSessions] = useState<GameRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const d = await api<{ customer: Customer; sessions: GameRow[] }>(`/api/customers/${id}`);
        if (!alive) return;
        setCustomer(d.customer);
        setSessions(d.sessions);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : t.common.failed);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, t.common.failed]);

  if (loading && !customer) {
    return (
      <AppShell>
        <PageShimmer variant="kpis" />
      </AppShell>
    );
  }

  if (error || !customer) {
    return (
      <AppShell>
        <p className="text-[#c8102e]">{error || t.common.noData}</p>
        <Link className="btn btn-ghost mt-3 inline-flex" href="/customers">
          {t.customer.backToList}
        </Link>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link className="text-sm" style={{ color: "var(--muted)" }} href="/customers">
            ← {t.customer.backToList}
          </Link>
          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl mt-1">
            {customer.name}
          </h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            {customer.phone || "—"}
            {customer.notes ? ` · ${customer.notes}` : ""}
          </p>
        </div>
        <Link className="btn btn-felt" href={`/memberships/${customer.id}`}>
          {t.customer.card}
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <div className="kpi">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.customer.sessions}</div>
          <div className="text-xl font-bold mt-1">{customer.stats.totalSessions}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.customer.spent}</div>
          <div className="text-xl font-bold mt-1">{money(customer.stats.totalSpent)}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.customer.totalPending}</div>
          <div className="text-xl font-bold mt-1 text-[#d4af37]">{money(customer.stats.pending)}</div>
        </div>
        <div className="kpi">
          <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.customer.time}</div>
          <div className="text-xl font-bold mt-1">{formatDurationHuman(customer.stats.totalMs)}</div>
        </div>
      </div>

      <h2 className="font-semibold mb-3">{t.customer.gameHistory}</h2>
      {sessions.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>{t.customer.noGames}</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>{t.table.table}</th>
                <th>{t.table.duration}</th>
                <th>{t.expense.amount}</th>
                <th>{t.payment.paid}</th>
                <th>{t.customer.pending}</th>
                <th>{t.payment.method}</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => {
                const extras = (s.sales ?? []).reduce((sum, line) => sum + Number(line.total || 0), 0);
                return (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">
                      <div className="font-medium">
                        {format(new Date(s.endTime ?? s.startTime), "dd MMM yyyy")}
                      </div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {format(new Date(s.startTime), "hh:mm a")}
                        {s.endTime ? ` – ${format(new Date(s.endTime), "hh:mm a")}` : ""}
                      </div>
                    </td>
                    <td>{s.table?.name ?? "—"}</td>
                    <td>{formatDurationHuman(s.durationMs)}</td>
                    <td>
                      {money(s.finalAmount)}
                      {extras > 0 ? (
                        <div className="text-xs" style={{ color: "var(--muted)" }}>
                          +{money(extras)} products
                        </div>
                      ) : null}
                    </td>
                    <td>{money(s.paidAmount)}</td>
                    <td>
                      {s.pendingAmount > 0 ? (
                        <span className="text-[#d4af37] font-medium">
                          {money(s.pendingAmount)}
                          {s.debtBucket === "QARZA" ? " · Qarza" : " · Pending"}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{s.paymentStatus}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
