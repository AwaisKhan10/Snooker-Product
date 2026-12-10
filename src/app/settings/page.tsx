"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { SelectField } from "@/components/select-field";
import { NumberField } from "@/components/number-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";

type Settings = {
  clubName: string;
  address?: string | null;
  phone?: string | null;
  currency: string;
  defaultHourlyRate: number;
  taxPercent: number;
  billingMethod: string;
  receiptFooter?: string | null;
};

export default function SettingsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin, loading } = useMe();
  const [form, setForm] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    api<{ settings: Settings }>("/api/settings").then((d) => setForm(d.settings));
  }, [isAdmin]);

  if (!loading && !isAdmin) return <AppShell><p>Admin only</p></AppShell>;
  if (!form) {
    return (
      <AppShell>
        <PageShimmer variant="form" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.settings.title}</h1>
      <div className="kpi grid md:grid-cols-2 gap-4 max-w-3xl">
        <h2 className="md:col-span-2 font-semibold">{t.settings.club}</h2>
        <label className="grid gap-1 text-sm">{t.settings.clubName}<input className="input" value={form.clubName} onChange={(e) => setForm({ ...form, clubName: e.target.value })} /></label>
        <label className="grid gap-1 text-sm">{t.settings.phone}<input className="input" value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
        <label className="grid gap-1 text-sm md:col-span-2">{t.settings.address}<input className="input" value={form.address ?? ""} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
        <label className="grid gap-1 text-sm">{t.settings.currency}<input className="input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></label>
        <label className="grid gap-1 text-sm">{t.settings.defaultRate}<NumberField value={form.defaultHourlyRate} onChange={(n) => setForm({ ...form, defaultHourlyRate: Math.max(0, n) })} /></label>
        <h2 className="md:col-span-2 font-semibold mt-2">{t.settings.billing}</h2>
        <label className="grid gap-1 text-sm">{t.settings.billingMethod}
          <SelectField value={form.billingMethod} onChange={(e) => setForm({ ...form, billingMethod: e.target.value })}>
            <option value="PER_MINUTE">{t.settings.perMinute}</option>
            <option value="PER_15">{t.settings.per15}</option>
            <option value="PER_30">{t.settings.per30}</option>
            <option value="PER_HOUR">{t.settings.perHour}</option>
          </SelectField>
        </label>
        <label className="grid gap-1 text-sm">{t.settings.tax}<NumberField value={form.taxPercent} onChange={(n) => setForm({ ...form, taxPercent: Math.max(0, n) })} /></label>
        <label className="grid gap-1 text-sm md:col-span-2">{t.settings.receiptFooter}<textarea className="input" value={form.receiptFooter ?? ""} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} /></label>
        <LoadingButton className="btn-gold md:col-span-2" loading={saving} onClick={async () => {
          setSaving(true);
          try {
            await api("/api/settings", { method: "PATCH", body: JSON.stringify(form) });
            setSaved(true);
            toast(t.common.saved);
            setTimeout(() => setSaved(false), 2000);
          } catch (e) {
            toast(e instanceof Error ? e.message : t.common.failed);
          } finally {
            setSaving(false);
          }
        }}>{saved ? t.settings.saved : t.settings.save}</LoadingButton>
        <button
          type="button"
          className="btn btn-felt text-center"
          onClick={async () => {
            try {
              const data = await api<unknown>("/api/backup");
              const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "snooker-backup.json";
              a.click();
              URL.revokeObjectURL(a.href);
              toast(t.common.saved);
            } catch (e) {
              toast(e instanceof Error ? e.message : t.common.failed);
            }
          }}
        >
          Database backup (JSON)
        </button>
      </div>
    </AppShell>
  );
}
