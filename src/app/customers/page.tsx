"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import { useMe } from "@/hooks/use-me";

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
  const { isAdmin } = useMe();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState({ name: "", phone: "", notes: "" });
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<Row | null>(null);
  const [editForm, setEditForm] = useState({ name: "", phone: "", notes: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ customers: Row[] }>(`/api/customers?q=${encodeURIComponent(q)}`);
      setRows(d.customers);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const id = window.setTimeout(() => {
      void load();
    }, q ? 350 : 0);
    return () => window.clearTimeout(id);
  }, [q]);

  async function save() {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await api("/api/customers", { method: "POST", body: JSON.stringify(form) });
      setForm({ name: "", phone: "", notes: "" });
      toast(t.common.saved);
      setOpen(false);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSaving(false);
    }
  }

  if (loading && rows.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="table" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <SoftRefreshBar show={loading && rows.length > 0} />
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.customer.title}</h1>
        <LoadingButton className="btn-gold" onClick={() => setOpen(true)}>{t.customer.add}</LoadingButton>
      </div>

      <input
        className="input mb-4 max-w-md"
        placeholder={t.customer.search}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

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
              <th>{t.common.actions}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link className="font-medium underline-offset-2 hover:underline" href={`/customers/${c.id}`}>
                    {c.name}
                  </Link>
                </td>
                <td>{c.phone ?? "—"}</td>
                <td>{c.stats.totalSessions}</td>
                <td>{formatDurationHuman(c.stats.totalMs)}</td>
                <td>{money(c.stats.totalSpent)}</td>
                <td>{money(c.stats.pending)}</td>
                <td>{c.stats.lastVisit ? format(new Date(c.stats.lastVisit), "dd MMM") : "—"}</td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    <Link className="btn btn-felt !min-h-8 text-xs" href={`/customers/${c.id}`}>
                      {t.customer.view}
                    </Link>
                    <Link className="btn btn-ghost !min-h-8 text-xs" href={`/memberships/${c.id}`}>
                      {t.customer.card}
                    </Link>
                {isAdmin ? (
                      <>
                      <LoadingButton
                        className="btn-ghost"
                        onClick={() => {
                          setEditFor(c);
                          setEditForm({ name: c.name, phone: c.phone ?? "", notes: c.notes ?? "" });
                        }}
                      >
                        {t.common.edit}
                      </LoadingButton>
                      <LoadingButton
                        className="btn-danger"
                        loading={deletingId === c.id}
                        onClick={async () => {
                          if (!confirm(t.common.confirmDelete)) return;
                          setDeletingId(c.id);
                          try {
                            await api(`/api/customers/${c.id}`, { method: "DELETE" });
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
                      </>
                ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <FormDialog
        open={open}
        title={t.customer.add}
        onClose={() => setOpen(false)}
        footer={
          <>
            <LoadingButton className="btn-ghost" onClick={() => setOpen(false)}>{t.session.cancel}</LoadingButton>
            <LoadingButton className="btn-gold" loading={saving} onClick={save}>{t.common.save}</LoadingButton>
          </>
        }
      >
        <label className="grid gap-1 text-sm">{t.customer.name}
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.customer.phone}
          <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.customer.notes}
          <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </label>
      </FormDialog>

      <FormDialog
        open={!!editFor}
        title={t.common.edit}
        onClose={() => setEditFor(null)}
        footer={
          <LoadingButton
            className="btn-gold"
            loading={savingEdit}
            onClick={async () => {
              if (!editFor || !editForm.name.trim()) return;
              setSavingEdit(true);
              try {
                await api(`/api/customers/${editFor.id}`, {
                  method: "PATCH",
                  body: JSON.stringify(editForm),
                });
                toast(t.common.updated);
                setEditFor(null);
                load();
              } catch (e) {
                toast(e instanceof Error ? e.message : t.common.failed);
              } finally {
                setSavingEdit(false);
              }
            }}
          >
            {t.common.save}
          </LoadingButton>
        }
      >
        <label className="grid gap-1 text-sm mb-3">{t.customer.name}
          <input className="input" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm mb-3">{t.customer.phone}
          <input className="input" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.customer.notes}
          <input className="input" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
        </label>
      </FormDialog>
    </AppShell>
  );
}
