"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { StartModal } from "@/components/session-modals";
import { SnookerTableCard, type SnookerTableTone } from "@/components/snooker-table-card";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { SelectField } from "@/components/select-field";
import { NumberField } from "@/components/number-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";

type Table = {
  id: string;
  name: string;
  type: string;
  hourlyRate: number;
  status: string;
  notes?: string | null;
};

const emptyForm = { name: "", type: "Standard", hourlyRate: 600, notes: "", status: "AVAILABLE" };
/** Idle / available tables — each seat gets a distinct felt color. */
const TABLE_TONES: SnookerTableTone[] = ["green", "blue", "purple", "teal"];

export default function TablesPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [tables, setTables] = useState<Table[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [startFor, setStartFor] = useState<Table | null>(null);
  const [currency, setCurrency] = useState("Rs.");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ tables: Table[] }>("/api/tables");
      setTables(d.tables);
      const s = await api<{ settings: { currency: string } }>("/api/settings");
      setCurrency(s.settings.currency);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setError("");
    setDialogOpen(true);
  }

  function openEdit(tb: Table) {
    setEditing(tb.id);
    setForm({
      name: tb.name,
      type: tb.type,
      hourlyRate: tb.hourlyRate,
      notes: tb.notes ?? "",
      status: tb.status === "MAINTENANCE" ? "MAINTENANCE" : "AVAILABLE",
    });
    setError("");
    setDialogOpen(true);
  }

  async function save() {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await api(`/api/tables/${editing}`, { method: "PATCH", body: JSON.stringify(form) });
        toast(t.common.saved);
      } else {
        await api("/api/tables", { method: "POST", body: JSON.stringify(form) });
        toast(t.common.saved);
      }
      setEditing(null);
      setForm(emptyForm);
      setError("");
      setDialogOpen(false);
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

  function tableNumber(tb: Table, index: number) {
    const match = tb.name.match(/(\d+)/);
    return match ? match[1]! : String(index + 1);
  }

  function tableTone(tb: Table, index: number): SnookerTableTone {
    if (tb.status === "PLAYING") return "black";
    if (tb.status === "MAINTENANCE") return "slate";
    return TABLE_TONES[index % TABLE_TONES.length]!;
  }

  function statusLabel(status: string) {
    if (status === "PLAYING") return t.table.inPlay;
    if (status === "MAINTENANCE") return t.table.maintenance;
    return t.table.available;
  }

  if (loading && tables.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="floor" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.nav.tables}</h1>
        {isAdmin ? (
          <LoadingButton className="btn-gold" onClick={openAdd}>{t.table.add}</LoadingButton>
        ) : null}
      </div>
      {error && !dialogOpen ? <p className="mb-4 text-sm text-[#c8102e]">{error}</p> : null}

      <div className="snooker-floor mb-6">
        {tables.map((tb, index) => (
          <SnookerTableCard
            key={tb.id}
            number={tableNumber(tb, index)}
            name={tb.name}
            tone={tableTone(tb, index)}
            status={
              tb.status === "PLAYING" ? (
                <span className="snooker-badge snooker-badge--live">
                  <span className="snooker-badge__dot" />
                  {statusLabel(tb.status)}
                </span>
              ) : (
                <span className="snooker-badge">{statusLabel(tb.status)}</span>
              )
            }
            footer={
              <div className="snooker-table__actions">
                {tb.status === "AVAILABLE" ? (
                  <LoadingButton className="btn-gold" onClick={() => setStartFor(tb)}>
                    {t.table.start}
                  </LoadingButton>
                ) : null}
                {isAdmin ? (
                  <>
                    <LoadingButton className="btn-ghost" onClick={() => openEdit(tb)}>
                      {t.common.edit}
                    </LoadingButton>
                    <LoadingButton
                      className="btn-danger"
                      loading={deletingId === tb.id}
                      onClick={() => removeTable(tb.id)}
                    >
                      {t.common.delete}
                    </LoadingButton>
                  </>
                ) : null}
              </div>
            }
          >
            <div className="snooker-table__label">{tb.name}</div>
            <div className="snooker-table__sub">{tb.type}</div>
            <div className="snooker-table__bill">
              {money(tb.hourlyRate, currency)}{t.table.perHour}
            </div>
            {tb.notes ? <div className="snooker-table__sub">{tb.notes}</div> : null}
          </SnookerTableCard>
        ))}
      </div>

      <FormDialog
        open={dialogOpen}
        title={editing ? t.table.edit : t.table.add}
        onClose={() => setDialogOpen(false)}
        footer={
          <>
            <LoadingButton className="btn-ghost" onClick={() => setDialogOpen(false)}>{t.session.cancel}</LoadingButton>
            <LoadingButton className="btn-gold" loading={saving} onClick={save}>{t.common.save}</LoadingButton>
          </>
        }
      >
        <label className="grid gap-1 text-sm">{t.table.name}
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.table.type}
          <input className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.table.hourlyRate}
          <NumberField value={form.hourlyRate} onChange={(n) => setForm({ ...form, hourlyRate: Math.max(0, n) })} />
        </label>
        <label className="grid gap-1 text-sm">{t.table.status}
          <SelectField value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="AVAILABLE">{t.table.available}</option>
            <option value="MAINTENANCE">{t.table.maintenance}</option>
          </SelectField>
        </label>
        <label className="grid gap-1 text-sm">{t.table.notes}
          <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </label>
        {error ? <p className="text-sm text-[#c8102e]">{error}</p> : null}
      </FormDialog>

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
