"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";
import { format } from "date-fns";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";

type Row = {
  id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
  stats: { totalSessions: number; totalMs: number; totalSpent: number; pending: number; lastVisit: string | null };
};

export default function CustomersPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState({ name: "", phone: "", notes: "" });
  const [saving, setSaving] = useState(false);

  async function load() {
    const d = await api<{ customers: Row[] }>(`/api/customers?q=${encodeURIComponent(q)}`);
    setRows(d.customers);
  }
  useEffect(() => { load(); }, [q]);

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.customer.title}</h1>
      <div className="kpi grid md:grid-cols-4 gap-3 mb-5">
        <input className="input md:col-span-4" placeholder={t.customer.search} value={q} onChange={(e) => setQ(e.target.value)} />
        <input className="input" placeholder={t.customer.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="input" placeholder={t.customer.phone} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <input className="input" placeholder={t.customer.notes} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <LoadingButton className="btn-gold" loading={saving} onClick={async () => {
          setSaving(true);
          try {
            await api("/api/customers", { method: "POST", body: JSON.stringify(form) });
            setForm({ name: "", phone: "", notes: "" });
            toast(t.common.added);
            load();
          } catch (e) {
            toast(e instanceof Error ? e.message : t.common.failed);
          } finally {
            setSaving(false);
          }
        }}>{t.customer.add}</LoadingButton>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>{t.customer.name}</th>
              <th>{t.customer.phone}</th>
              <th>{t.customer.sessions}</th>
              <th>{t.customer.time}</th>
              <th>{t.customer.spent}</th>
              <th>{t.customer.pending}</th>
              <th>{t.customer.lastVisit}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.phone ?? "—"}</td>
                <td>{c.stats.totalSessions}</td>
                <td>{formatDurationHuman(c.stats.totalMs)}</td>
                <td>{money(c.stats.totalSpent)}</td>
                <td>{money(c.stats.pending)}</td>
                <td>{c.stats.lastVisit ? format(new Date(c.stats.lastVisit), "dd MMM") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
