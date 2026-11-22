"use client";

import Image from "next/image";
import { formatDurationHuman } from "@/lib/billing";
import { money } from "@/lib/format";
import { format } from "date-fns";

export function Receipt({
  clubName,
  address,
  phone,
  footer,
  currency,
  session,
}: {
  clubName: string;
  address?: string | null;
  phone?: string | null;
  footer?: string | null;
  currency: string;
  session: {
    table?: { name: string };
    customer?: { name: string } | null;
    startTime: string | Date;
    endTime?: string | Date | null;
    durationMs: number;
    automaticAmount: number;
    discount: number;
    finalAmount: number;
    paidAmount: number;
    paymentStatus: string;
    sales?: Array<{ quantity: number; total: number; product?: { name: string } }>;
  };
}) {
  return (
    <div id="receipt" className="mx-auto max-w-sm bg-white text-black p-6 rounded-xl">
      <div className="mx-auto mb-3 flex justify-center">
        <span className="relative inline-flex h-16 w-24 overflow-hidden rounded-lg bg-black">
          <Image
            src="/psl-logo.png"
            alt={clubName}
            width={96}
            height={64}
            className="h-full w-full object-contain"
          />
        </span>
      </div>
      <h1 className="text-center font-[family-name:var(--font-display)] text-2xl">{clubName}</h1>
      <p className="text-center text-xs opacity-70">{address}<br />{phone}</p>
      <hr className="my-3" />
      <p>Customer: {session.customer?.name ?? "Walk-in"}</p>
      <p>Table: {session.table?.name}</p>
      <p>Start: {format(new Date(session.startTime), "hh:mm a")}</p>
      <p>End: {session.endTime ? format(new Date(session.endTime), "hh:mm a") : "—"}</p>
      <p>Duration: {formatDurationHuman(session.durationMs)}</p>
      <hr className="my-3" />
      <p>Snooker Charges: {money(session.automaticAmount, currency)}</p>
      {(session.sales || []).map((s, i) => (
        <p key={i}>{s.quantity} × {s.product?.name}: {money(s.total, currency)}</p>
      ))}
      {session.discount > 0 && <p>Discount: {money(session.discount, currency)}</p>}
      <p className="font-bold text-lg mt-2">Final Total: {money(session.finalAmount, currency)}</p>
      <p>Payment: {session.paymentStatus} ({money(session.paidAmount, currency)})</p>
      {footer && <p className="text-center text-xs mt-4 opacity-70">{footer}</p>}
    </div>
  );
}
