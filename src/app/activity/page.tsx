"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";

export default function ActivityPage() {
  const { t } = useI18n();
  const { isAdmin, loading } = useMe();
  const [logs, setLogs] = useState<Array<{ id: string; details: string; createdAt: string; user?: { name: string } | null }>>([]);

  useEffect(() => {
    if (!isAdmin) return;
    api<{ logs: typeof logs }>("/api/activity").then((d) => setLogs(d.logs));
  }, [isAdmin]);

  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;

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
