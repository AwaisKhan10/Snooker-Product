"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { SelectField } from "@/components/select-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";

type Staff = { id: string; name: string; email: string; role: string; active: boolean };

export default function StaffPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { me, isAdmin, loading } = useMe();
  const [users, setUsers] = useState<Staff[]>([]);
  const [form, setForm] = useState({ name: "", email: "", password: "staff123", role: "STAFF" });
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(true);

  async function load() {
    setPageLoading(true);
    try {
      setUsers((await api<{ users: Staff[] }>("/api/staff")).users);
    } finally {
      setPageLoading(false);
    }
  }
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);
  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;
  if ((loading || pageLoading) && users.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="table" />
      </AppShell>
    );
  }

  async function save() {
    if (!form.name.trim() || !form.email.trim()) return;
    setSaving(true);
    try {
      await api("/api/staff", { method: "POST", body: JSON.stringify(form) });
      toast(t.common.saved);
      setForm({ name: "", email: "", password: "staff123", role: "STAFF" });
      setOpen(false);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSaving(false);
    }
  }

  async function toggleBlock(u: Staff) {
    if (u.id === me?.id) {
      toast(t.common.failed);
      return;
    }
    if (u.active && !confirm(t.staff.confirmBlock)) return;
    setBusyId(u.id);
    try {
      await api(`/api/staff/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !u.active }),
      });
      toast(u.active ? t.common.blocked : t.common.unblocked);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyId(null);
    }
  }

  async function removeStaff(u: Staff) {
    if (u.id === me?.id) {
      toast(t.common.failed);
      return;
    }
    if (!confirm(t.staff.confirmDelete)) return;
    setBusyId(u.id);
    try {
      await api(`/api/staff/${u.id}`, { method: "DELETE" });
      toast(t.common.deleted);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.staff.title}</h1>
        <LoadingButton className="btn-gold" onClick={() => setOpen(true)}>{t.staff.add}</LoadingButton>
      </div>

      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>{t.staff.role}</th>
              <th>{t.staff.active}</th>
              <th>{t.common.actions}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.role === "ADMIN" ? t.staff.admin : t.staff.cashier}</td>
                <td>{u.active ? t.staff.active : t.staff.blocked}</td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    {u.id !== me?.id ? (
                      <>
                        <LoadingButton
                          className={u.active ? "btn-ghost" : "btn-felt"}
                          loading={busyId === u.id}
                          onClick={() => toggleBlock(u)}
                        >
                          {u.active ? t.staff.block : t.staff.unblock}
                        </LoadingButton>
                        <LoadingButton
                          className="btn-danger"
                          loading={busyId === u.id}
                          onClick={() => removeStaff(u)}
                        >
                          {t.common.delete}
                        </LoadingButton>
                      </>
                    ) : (
                      <span className="text-xs" style={{ color: "var(--muted)" }}>—</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <FormDialog
        open={open}
        title={t.staff.add}
        onClose={() => setOpen(false)}
        footer={
          <>
            <LoadingButton className="btn-ghost" onClick={() => setOpen(false)}>{t.session.cancel}</LoadingButton>
            <LoadingButton className="btn-gold" loading={saving} onClick={save}>{t.common.save}</LoadingButton>
          </>
        }
      >
        <label className="grid gap-1 text-sm">Name
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">Email
          <input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.staff.password}
          <input className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.staff.role}
          <SelectField value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="STAFF">{t.staff.cashier}</option>
            <option value="ADMIN">{t.staff.admin}</option>
          </SelectField>
        </label>
      </FormDialog>
    </AppShell>
  );
}
