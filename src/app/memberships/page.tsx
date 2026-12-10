"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer, SoftRefreshBar } from "@/components/shimmer";
import { NumberField } from "@/components/number-field";
import { SelectField } from "@/components/select-field";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { toDateTimeLocalValue } from "@/lib/dates";

type Plan = { id: string; name: string; amount: number; durationDays: number; notes?: string | null };
type Member = {
  id: string;
  name: string;
  phone?: string | null;
  memberCode: string;
  membershipPlan?: string | null;
  membershipAmount?: number;
  membershipStart?: string | null;
  membershipEnd?: string | null;
  membershipStatus: "ACTIVE" | "EXPIRED" | "NONE";
  daysLeft?: number | null;
  stats: { totalSpent: number; lastVisit: string | null };
};

export default function MembershipsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [q, setQ] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [planName, setPlanName] = useState("Gold");
  const [amount, setAmount] = useState(8000);
  const [durationDays, setDurationDays] = useState(90);
  const [notes, setNotes] = useState("");
  const [start, setStart] = useState(() => toDateTimeLocalValue(new Date()));
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ members: Member[]; plans: Plan[] }>(
        `/api/memberships?q=${encodeURIComponent(q)}`,
      );
      setMembers(d.members);
      setPlans(d.plans);
      if (d.plans[0] && !open) {
        setPlanName(d.plans.find((p) => p.name === "Gold")?.name ?? d.plans[0].name);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [q]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.name === planName),
    [plans, planName],
  );

  useEffect(() => {
    if (!selectedPlan) return;
    setAmount(selectedPlan.amount);
    setDurationDays(selectedPlan.durationDays);
    setNotes(selectedPlan.notes ?? "");
  }, [selectedPlan?.id]);

  async function assign() {
    if (!customerId) return;
    setSaving(true);
    try {
      await api("/api/memberships", {
        method: "POST",
        body: JSON.stringify({
          customerId,
          planName,
          amount,
          durationDays,
          notes,
          start: new Date(start).toISOString(),
        }),
      });
      toast(t.common.saved);
      setOpen(false);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSaving(false);
    }
  }

  function statusLabel(status: Member["membershipStatus"]) {
    if (status === "ACTIVE") return t.membership.active;
    if (status === "EXPIRED") return t.membership.expired;
    return t.membership.none;
  }

  if (loading && members.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="cards" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <SoftRefreshBar show={loading && members.length > 0} />
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">
          {t.membership.title}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link className="btn btn-ghost" href="/memberships/scan">
            {t.membership.scan}
          </Link>
          {isAdmin ? (
            <LoadingButton
              className="btn-gold"
              onClick={() => {
                setCustomerId(members[0]?.id ?? "");
                setOpen(true);
              }}
            >
              {t.membership.assign}
            </LoadingButton>
          ) : null}
        </div>
      </div>

      <input
        className="input mb-4 max-w-md"
        placeholder={t.customer.search}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {members.map((m) => (
          <Link key={m.id} href={`/memberships/${m.id}`} className="member-list-card">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-lg">{m.name}</div>
                <div className="text-sm" style={{ color: "var(--muted)" }}>
                  {m.memberCode} · {m.phone || "—"}
                </div>
              </div>
              <span className={`member-status member-status--${m.membershipStatus.toLowerCase()}`}>
                {statusLabel(m.membershipStatus)}
              </span>
            </div>
            <div className="mt-3 text-sm">
              {m.membershipPlan || "—"}
              {m.membershipEnd
                ? ` · ${format(new Date(m.membershipEnd), "dd MMM yyyy")}`
                : ""}
              {m.daysLeft != null && m.membershipStatus === "ACTIVE"
                ? ` · ${m.daysLeft}d`
                : ""}
            </div>
            <div className="mt-2 font-semibold text-[#d4af37]">
              {money(m.stats.totalSpent)} LTV
            </div>
          </Link>
        ))}
        {members.length === 0 ? (
          <div className="kpi" style={{ color: "var(--muted)" }}>{t.common.noData}</div>
        ) : null}
      </div>

      <FormDialog
        open={open}
        title={t.membership.assign}
        onClose={() => setOpen(false)}
        footer={
          <>
            <LoadingButton className="btn-ghost" onClick={() => setOpen(false)}>
              {t.session.cancel}
            </LoadingButton>
            <LoadingButton className="btn-gold" loading={saving} disabled={!customerId} onClick={assign}>
              {t.common.save}
            </LoadingButton>
          </>
        }
      >
        <label className="grid gap-1 text-sm">
          {t.membership.pickMember}
          <SelectField value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">—</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {m.memberCode}
              </option>
            ))}
          </SelectField>
        </label>
        <label className="grid gap-1 text-sm">
          {t.membership.plan}
          <SelectField
            value={planName}
            onChange={(e) => setPlanName(e.target.value)}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </label>
        <label className="grid gap-1 text-sm">
          {t.membership.amount}
          <NumberField value={amount} onChange={setAmount} min={0} />
        </label>
        <label className="grid gap-1 text-sm">
          {t.membership.durationDays}
          <NumberField value={durationDays} onChange={(n) => setDurationDays(Math.max(1, n))} min={1} />
        </label>
        <label className="grid gap-1 text-sm">
          {t.membership.start}
          <input
            className="input"
            type="datetime-local"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          {t.membership.planNotes}
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </FormDialog>
    </AppShell>
  );
}
