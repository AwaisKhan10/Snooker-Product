"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { SelectField } from "@/components/select-field";
import { NumberField } from "@/components/number-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";

const CATS = ["ELECTRICITY", "RENT", "STAFF_SALARY", "MAINTENANCE", "TEA_DRINKS", "EQUIPMENT", "OTHER"] as const;

export default function ExpensesPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin, loading } = useMe();
  const [rows, setRows] = useState<Array<{ id: string; category: string; amount: number; note?: string | null; date: string; user: { name: string } }>>([]);
  const [form, setForm] = useState({ category: "ELECTRICITY", amount: 0, note: "", date: new Date().toISOString().slice(0, 10) });
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(true);

  async function load() {
    setPageLoading(true);
    try {
      const d = await api<{ expenses: typeof rows }>("/api/expenses");
      setRows(d.expenses);
    } finally {
      setPageLoading(false);
    }
  }
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);

  const labels: Record<string, string> = {
    ELECTRICITY: t.expense.electricity,
    RENT: t.expense.rent,
    STAFF_SALARY: t.expense.salary,
    MAINTENANCE: t.expense.maintenance,
    TEA_DRINKS: t.expense.drinks,
    EQUIPMENT: t.expense.equipment,
    OTHER: t.expense.other,
  };

  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;
  if ((loading || pageLoading) && rows.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="table" />
      </AppShell>
    );
  }

  async function save() {
    setSaving(true);
    try {
      await api("/api/expenses", { method: "POST", body: JSON.stringify(form) });
      toast(t.common.saved);
      setForm({ category: "ELECTRICITY", amount: 0, note: "", date: new Date().toISOString().slice(0, 10) });
      setOpen(false);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.expense.title}</h1>
        <LoadingButton className="btn-gold" onClick={() => setOpen(true)}>{t.expense.add}</LoadingButton>
      </div>

      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>{t.expense.date}</th>
              <th>{t.expense.category}</th>
              <th>{t.expense.amount}</th>
              <th>{t.expense.note}</th>
              <th>Staff</th>
              <th>{t.common.actions}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{format(new Date(r.date), "dd MMM yyyy")}</td>
                <td>{labels[r.category] ?? r.category}</td>
                <td>{money(r.amount)}</td>
                <td>{r.note ?? "—"}</td>
                <td>{r.user.name}</td>
                <td>
                  <LoadingButton
                    className="btn-danger"
                    loading={deletingId === r.id}
                    onClick={async () => {
                      if (!confirm(t.common.confirmDelete)) return;
                      setDeletingId(r.id);
                      try {
                        await api(`/api/expenses/${r.id}`, { method: "DELETE" });
                        toast(t.common.deleted);
                        load();
                      } catch (e) {
                        toast(e instanceof Error ? e.message : t.common.failed);
                      } finally {
                        setDeletingId(null);
                      }
                    }}
                  >
                    {t.common.delete}
                  </LoadingButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <FormDialog
        open={open}
        title={t.expense.add}
        onClose={() => setOpen(false)}
        footer={
          <>
            <LoadingButton className="btn-ghost" onClick={() => setOpen(false)}>{t.session.cancel}</LoadingButton>
            <LoadingButton className="btn-gold" loading={saving} onClick={save}>{t.common.save}</LoadingButton>
          </>
        }
      >
        <label className="grid gap-1 text-sm">{t.expense.category}
          <SelectField value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATS.map((c) => <option key={c} value={c}>{labels[c]}</option>)}
          </SelectField>
        </label>
        <label className="grid gap-1 text-sm">{t.expense.amount}
          <NumberField value={form.amount} onChange={(n) => setForm({ ...form, amount: Math.max(0, n) })} />
        </label>
        <label className="grid gap-1 text-sm">{t.expense.date}
          <input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.expense.note}
          <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </label>
      </FormDialog>
    </AppShell>
  );
}
