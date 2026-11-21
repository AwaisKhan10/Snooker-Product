"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { SelectField } from "@/components/select-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";

const CATS = ["ELECTRICITY", "RENT", "STAFF_SALARY", "MAINTENANCE", "TEA_DRINKS", "EQUIPMENT", "OTHER"] as const;

export default function ExpensesPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin, loading } = useMe();
  const [rows, setRows] = useState<Array<{ id: string; category: string; amount: number; note?: string | null; date: string; user: { name: string } }>>([]);
  const [form, setForm] = useState({ category: "ELECTRICITY", amount: 0, note: "", date: new Date().toISOString().slice(0, 10) });
  const [saving, setSaving] = useState(false);

  async function load() {
    const d = await api<{ expenses: typeof rows }>("/api/expenses");
    setRows(d.expenses);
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

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.expense.title}</h1>
      <div className="kpi grid md:grid-cols-5 gap-3 mb-5">
        <SelectField value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {CATS.map((c) => <option key={c} value={c}>{labels[c]}</option>)}
        </SelectField>
        <input className="input" type="number" placeholder={t.expense.amount} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
        <input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <input className="input" placeholder={t.expense.note} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        <LoadingButton className="btn-gold" loading={saving} onClick={async () => {
          setSaving(true);
          try {
            await api("/api/expenses", { method: "POST", body: JSON.stringify(form) });
            toast(t.common.added);
            load();
          } catch (e) {
            toast(e instanceof Error ? e.message : t.common.failed);
          } finally {
            setSaving(false);
          }
        }}>{t.expense.add}</LoadingButton>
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
