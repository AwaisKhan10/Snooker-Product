"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { StartModal } from "@/components/session-modals";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { SelectField } from "@/components/select-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";

type Table = {
  id: string;
  name: string;
  type: string;
  hourlyRate: number;
  status: string;
  notes?: string | null;
};

export default function TablesPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [tables, setTables] = useState<Table[]>([]);
  const [form, setForm] = useState({ name: "", type: "Standard", hourlyRate: 600, notes: "", status: "AVAILABLE" });
  const [editing, setEditing] = useState<string | null>(null);
  const [startFor, setStartFor] = useState<Table | null>(null);
  const [currency, setCurrency] = useState("Rs.");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function load() {
    const d = await api<{ tables: Table[] }>("/api/tables");
    setTables(d.tables);
    const s = await api<{ settings: { currency: string } }>("/api/settings");
    setCurrency(s.settings.currency);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    setSaving(true);
    try {
      if (editing) {
        await api(`/api/tables/${editing}`, { method: "PATCH", body: JSON.stringify(form) });
        toast(t.common.updated);
      } else {
        await api("/api/tables", { method: "POST", body: JSON.stringify(form) });
        toast(t.common.added);
      }
      setEditing(null);
      setForm({ name: "", type: "Standard", hourlyRate: 600, notes: "", status: "AVAILABLE" });
      setError("");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.failed);
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSaving(false);
    }
  }

  async function removeTable(id: string) {
    if (!confirm(t.table.confirmDelete)) return;
    setError("");
    setDeletingId(id);
    try {
      await api(`/api/tables/${id}`, { method: "DELETE" });
      toast(t.common.deleted);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t.table.cannotDelete);
      toast(e instanceof Error ? e.message : t.table.cannotDelete);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <AppShell>
      <div className="flex items-center justify-between mb-5">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">{t.nav.tables}</h1>
      </div>
      {error && <p className="mb-4 text-sm text-[#c8102e]">{error}</p>}
      {isAdmin && (
        <div className="kpi mb-5 grid md:grid-cols-5 gap-3">
          <input className="input" placeholder={t.table.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className="input" placeholder={t.table.type} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} />
          <input className="input" type="number" placeholder={t.table.hourlyRate} value={form.hourlyRate} onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })} />
          <SelectField value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="AVAILABLE">{t.table.available}</option>
            <option value="MAINTENANCE">{t.table.maintenance}</option>
          </SelectField>
          <LoadingButton className="btn-gold" loading={saving} onClick={save}>{editing ? t.common.save : t.table.add}</LoadingButton>
        </div>
      )}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>{t.table.name}</th>
              <th>{t.table.type}</th>
              <th>{t.table.hourlyRate}</th>
              <th>{t.table.status}</th>
              <th>{t.table.notes}</th>
              <th>{t.common.actions}</th>
            </tr>
          </thead>
          <tbody>
            {tables.map((tb) => (
              <tr key={tb.id}>
                <td>{tb.name}</td>
                <td>{tb.type}</td>
                <td>{money(tb.hourlyRate, currency)}{t.table.perHour}</td>
                <td>{tb.status}</td>
                <td>{tb.notes ?? "—"}</td>
                <td className="flex gap-2">
                  {tb.status === "AVAILABLE" && (
                    <LoadingButton className="btn-gold" onClick={() => setStartFor(tb)}>{t.table.start}</LoadingButton>
                  )}
                  {isAdmin && (
                    <>
                      <LoadingButton className="btn-ghost" onClick={() => { setEditing(tb.id); setForm({ name: tb.name, type: tb.type, hourlyRate: tb.hourlyRate, notes: tb.notes ?? "", status: tb.status }); }}>{t.common.edit}</LoadingButton>
                      <LoadingButton className="btn-danger" loading={deletingId === tb.id} onClick={() => removeTable(tb.id)}>{t.common.delete}</LoadingButton>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <StartModal
        open={!!startFor}
        tableId={startFor?.id ?? ""}
        tableName={startFor?.name ?? ""}
        onClose={() => setStartFor(null)}
        onDone={load}
      />
    </AppShell>
  );
}
