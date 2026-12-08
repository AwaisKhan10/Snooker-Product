"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/shell";
import { MembershipCard, type MemberCardData } from "@/components/membership-card";
import { LoadingButton } from "@/components/loading-button";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";

export default function ScanMembershipPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [member, setMember] = useState<MemberCardData | null>(null);
  const [valid, setValid] = useState<boolean | null>(null);

  async function verify() {
    const value = code.trim();
    if (!value) return;
    setBusy(true);
    try {
      const d = await api<{ member: MemberCardData; valid: boolean }>(
        `/api/memberships/scan?code=${encodeURIComponent(value)}`,
      );
      setMember(d.member);
      setValid(d.valid);
      toast(d.valid ? t.membership.valid : t.membership.invalid);
    } catch (e) {
      setMember(null);
      setValid(false);
      toast(e instanceof Error ? e.message : t.membership.notFound);
    } finally {
      setBusy(false);
    }
  }

  async function checkIn() {
    if (!member) return;
    setBusy(true);
    try {
      await api("/api/memberships/checkin", {
        method: "POST",
        body: JSON.stringify({ customerId: member.id }),
      });
      toast(t.membership.checkedIn);
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">
          {t.membership.scan}
        </h1>
      </div>

      <div className="kpi mb-5 max-w-xl grid gap-3">
        <label className="grid gap-1 text-sm">
          {t.membership.enterCode}
          <input
            className="input font-mono tracking-wider uppercase"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") verify();
            }}
            placeholder="PSL-XXXXXX"
            autoFocus
          />
        </label>
        <LoadingButton className="btn-gold" loading={busy} onClick={verify}>
          {t.membership.verify}
        </LoadingButton>
      </div>

      {valid != null ? (
        <div className={`mb-4 text-sm font-semibold ${valid ? "text-[#22c55e]" : "text-[#ff7b8a]"}`}>
          {valid ? t.membership.valid : t.membership.invalid}
        </div>
      ) : null}

      {member ? (
        <div className="grid lg:grid-cols-[minmax(0,420px)_1fr] gap-4 items-start">
          <MembershipCard member={member} />
          <div className="grid gap-2">
            {valid ? (
              <LoadingButton className="btn-felt" loading={busy} onClick={checkIn}>
                {t.membership.checkIn}
              </LoadingButton>
            ) : null}
            <Link className="btn btn-ghost text-center" href={`/memberships/${member.id}`}>
              {t.membership.openCard}
            </Link>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
