"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { SelectField } from "@/components/select-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";

type Staff = { id: string; name: string; email: string; role: string; active: boolean };

export default function StaffPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin, loading } = useMe();
  const [users, setUsers] = useState<Staff[]>([]);
  const [form, setForm] = useState({ name: "", email: "", password: "staff123", role: "STAFF" });
  const [saving, setSaving] = useState(false);

  async function load() {
    setUsers((await api<{ users: Staff[] }>("/api/staff")).users);
  }
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);
  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.staff.title}</h1>
      <div className="kpi grid md:grid-cols-5 gap-3 mb-5">
        <input className="input" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="input" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input className="input" placeholder={t.staff.password} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <SelectField value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="STAFF">{t.staff.cashier}</option>
          <option value="ADMIN">{t.staff.admin}</option>
        </SelectField>
        <LoadingButton className="btn-gold" loading={saving} onClick={async () => {
          setSaving(true);
          try {
            await api("/api/staff", { method: "POST", body: JSON.stringify(form) });
            toast(t.common.added);
            load();
          } catch (e) {
            toast(e instanceof Error ? e.message : t.common.failed);
          } finally {
            setSaving(false);
          }
        }}>{t.staff.add}</LoadingButton>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>{t.staff.role}</th>
              <th>{t.staff.active}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.role}</td>
                <td>{u.active ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
