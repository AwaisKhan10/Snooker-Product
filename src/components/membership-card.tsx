"use client";

import { format } from "date-fns";
import { useI18n } from "@/i18n/provider";
import { money } from "@/lib/format";

export type MemberCardData = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  dateOfBirth?: string | null;
  memberCode: string;
  membershipPlan?: string | null;
  membershipAmount?: number;
  membershipStart?: string | null;
  membershipEnd?: string | null;
  membershipNotes?: string | null;
  membershipStatus?: "ACTIVE" | "EXPIRED" | "NONE";
  daysLeft?: number | null;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function MembershipCard({
  member,
  currency = "Rs.",
  clubName = "Peshawar Snooker Lounge",
}: {
  member: MemberCardData;
  currency?: string;
  clubName?: string;
}) {
  const { t } = useI18n();
  const status = member.membershipStatus ?? "NONE";
  const statusLabel =
    status === "ACTIVE" ? t.membership.active : status === "EXPIRED" ? t.membership.expired : t.membership.none;
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(member.memberCode)}`;

  return (
    <article className="member-card" id={`member-card-${member.id}`}>
      <div className="member-card__top">
        <div className="member-card__avatar" aria-hidden>
          {initials(member.name) || "M"}
        </div>
        <div className="min-w-0">
          <div className="member-card__name-row">
            <h2 className="member-card__name">{member.name}</h2>
            <span className={`member-status member-status--${status.toLowerCase()}`}>
              ● {statusLabel}
            </span>
          </div>
          <div className="member-card__club">{clubName}</div>
          <div className="member-card__code">{member.memberCode}</div>
        </div>
      </div>

      <div className="member-card__grid">
        <div>
          <div className="member-card__label">{t.membership.plan}</div>
          <div className="member-card__value">{member.membershipPlan || "—"}</div>
          <div className="member-card__meta">
            {member.membershipStart && member.membershipEnd
              ? `${format(new Date(member.membershipStart), "dd MMM yyyy")} → ${format(new Date(member.membershipEnd), "dd MMM yyyy")}`
              : "—"}
          </div>
        </div>
        <div>
          <div className="member-card__label">{t.membership.amount}</div>
          <div className="member-card__value">{money(member.membershipAmount || 0, currency)}</div>
          <div className="member-card__renew">
            {t.membership.renew}:{" "}
            {status === "ACTIVE" && member.daysLeft != null
              ? `${member.daysLeft}d ${t.membership.daysLeft}`
              : "—"}
          </div>
        </div>
      </div>

      {member.membershipNotes ? (
        <div className="member-card__block">
          <div className="member-card__label">{t.membership.planNotes}</div>
          <div className="member-card__notes">{member.membershipNotes}</div>
        </div>
      ) : null}

      <div className="member-card__grid member-card__grid--3">
        <div>
          <div className="member-card__label">{t.customer.phone}</div>
          <div className="member-card__value member-card__value--sm">{member.phone || "—"}</div>
        </div>
        <div>
          <div className="member-card__label">{t.membership.email}</div>
          <div className="member-card__value member-card__value--sm">{member.email || "—"}</div>
        </div>
        <div>
          <div className="member-card__label">{t.membership.dob}</div>
          <div className="member-card__value member-card__value--sm">
            {member.dateOfBirth ? format(new Date(member.dateOfBirth), "dd MMM yyyy") : "—"}
          </div>
        </div>
      </div>

      <div className="member-card__qr-wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="member-card__qr" src={qr} alt={member.memberCode} width={180} height={180} />
        <p className="member-card__qr-hint">{t.membership.showAtEntrance}</p>
      </div>
    </article>
  );
}
