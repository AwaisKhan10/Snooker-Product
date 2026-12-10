"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { PageShimmer } from "@/components/shimmer";

export default function ActivityPage() {
  const { t } = useI18n();
  const { isAdmin, loading } = useMe();
  const [logs, setLogs] = useState<Array<{ id: string; details: string; createdAt: string; user?: { name: string } | null }>>([]);
  const [pageLoading, setPageLoading] = useState(true);

  useEffect(() => {
    if (!isAdmin) return;
    setPageLoading(true);
    api<{ logs: typeof logs }>("/api/activity")
      .then((d) => setLogs(d.logs))
      .finally(() => setPageLoading(false));
  }, [isAdmin]);

  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;
  if ((loading || pageLoading) && logs.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="table" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.nav.activity}</h1>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td>{format(new Date(l.createdAt), "dd MMM hh:mm a")}</td>
                <td>{l.user?.name ?? "System"}</td>
                <td>{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
