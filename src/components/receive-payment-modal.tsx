"use client";

import { useMemo, useState, useEffect } from "react";
import { format } from "date-fns";
import { FormDialog } from "@/components/form-dialog";
import { LoadingButton } from "@/components/loading-button";
import { SelectField } from "@/components/select-field";
import { useI18n } from "@/i18n/provider";
import { applyAdjustments, formatDurationHuman, roundMoney } from "@/lib/billing";
import { money } from "@/lib/format";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";

export type ReceivePending = {
  id: string;
  pendingAmount: number;
  finalAmount: number;
  paidAmount: number;
  automaticAmount?: number;
  discount?: number;
  manualAdjustment?: number;
  durationMs?: number;
  startTime?: string;
  endTime?: string | null;
  customer?: { name: string } | null;
  table: { name: string };
  sales?: Array<{ id?: string; quantity: number; total: number; product?: { name: string } }>;
};

function methodLabel(t: ReturnType<typeof useI18n>["t"], method: string) {
  const key = method.toUpperCase() as PaymentMethod;
  const map: Record<PaymentMethod, string> = {
    CASH: t.payment.cash,
    EASYPAISA: t.payment.easypaisa,
    JAZZCASH: t.payment.jazzcash,
    CARD: t.payment.card,
    BANK: t.payment.bank,
    OTHER: t.payment.other,
  };
  return map[key] ?? method;
}

export function ReceivePaymentModal({
  open,
  pending,
  initialMethod = "CASH",
  saving,
  onClose,
  onSubmit,
}: {
  open: boolean;
  pending: ReceivePending | null;
  initialMethod?: PaymentMethod;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: { amount: number; method: PaymentMethod; discount: number }) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [discount, setDiscount] = useState(0);
  const [payNow, setPayNow] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reason, setReason] = useState("");

  const extras = useMemo(
    () => (pending?.sales ?? []).reduce((sum, line) => sum + Number(line.total || 0), 0),
    [pending],
  );

  const automatic = pending?.automaticAmount ?? Math.max(0, (pending?.finalAmount ?? 0) - extras + (pending?.discount ?? 0));
  const alreadyPaid = pending?.paidAmount ?? 0;

  const finalAmount = useMemo(() => {
    if (!pending) return 0;
    const snooker = applyAdjustments(automatic, discount, pending.manualAdjustment || 0);
    return roundMoney(snooker + extras);
  }, [pending, automatic, discount, extras]);

  const due = Math.max(0, roundMoney(finalAmount - alreadyPaid));
  const remainingAfter = Math.max(0, roundMoney(due - payNow));

  useEffect(() => {
    if (!open || !pending) return;
    setDiscount(pending.discount ?? 0);
    setPayNow(pending.pendingAmount);
    setMethod(initialMethod);
    setReason("");
  }, [open, pending?.id, initialMethod]);

  useEffect(() => {
    if (!open) return;
    setPayNow((prev) => Math.min(prev, due));
  }, [open, due]);

  if (!pending) return null;

  return (
    <FormDialog
      open={open}
      title={t.payment.receive}
      onClose={onClose}
      footer={
        <LoadingButton
          className="btn-gold"
          loading={saving}
          onClick={() => onSubmit({ amount: payNow, method, discount })}
        >
          {t.payment.receive}
        </LoadingButton>
      }
    >
      <p className="text-sm" style={{ color: "var(--muted)" }}>
        {pending.customer?.name ?? "Walk-in"} · {pending.table.name}
        {pending.startTime
          ? ` · ${format(new Date(pending.startTime), "hh:mm a")}${
              pending.endTime ? ` → ${format(new Date(pending.endTime), "hh:mm a")}` : ""
            }`
          : ""}
      </p>

      <div className="grid grid-cols-2 gap-3 text-sm">
        {pending.durationMs != null ? (
          <div className="kpi">
            {t.table.duration}
            <div className="text-lg font-bold">{formatDurationHuman(pending.durationMs)}</div>
          </div>
        ) : null}
        <div className="kpi">
          {t.session.autoBill}
          <div className="text-lg font-bold">{money(automatic)}</div>
        </div>
      </div>

      {(pending.sales?.length ?? 0) > 0 && (
        <div className="table-wrap">
          <table className="data text-sm">
            <thead>
              <tr>
                <th>{t.session.itemName}</th>
                <th>{t.session.qty}</th>
                <th>{t.session.itemPrice}</th>
              </tr>
            </thead>
            <tbody>
              {pending.sales!.map((line, i) => (
                <tr key={line.id ?? `${line.product?.name}-${i}`}>
                  <td>{line.product?.name ?? "Item"}</td>
                  <td>{line.quantity ?? 1}</td>
                  <td>{money(line.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>{t.session.snookerCharges}: {money(automatic)}</div>
        <div>{t.session.products}: {money(extras)}</div>
      </div>

      <label className="grid gap-1 text-sm">
        {t.session.discount}
        <input
          className="input"
          type="number"
          min={0}
          step="1"
          placeholder="e.g. 50"
          value={discount}
          onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
        />
      </label>

      <label className="grid gap-1 text-sm">
        {t.session.reason}
        <input
          className="input"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Customer discount"
        />
      </label>

      <div className="kpi grid gap-3">
        <div className="grid grid-cols-3 gap-2 text-center text-sm">
          <div>
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.final}</div>
            <div className="text-lg font-bold mt-1">{money(finalAmount)}</div>
          </div>
          <div>
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.paidNow}</div>
            <div className="text-lg font-bold mt-1">{money(Math.min(payNow, due))}</div>
          </div>
          <div>
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.session.pendingQarza}</div>
            <div className="text-lg font-bold mt-1 text-[#d4af37]">{money(remainingAfter)}</div>
          </div>
        </div>

        <div className="text-sm" style={{ color: "var(--muted)" }}>
          {t.session.paid}: {money(alreadyPaid)} · {t.session.remaining}: {money(due)}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => setPayNow(due)}>
            {t.session.payFull}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const beforeDiscount = roundMoney(automatic + (pending.manualAdjustment || 0) + extras);
              setDiscount(Math.max(0, roundMoney(beforeDiscount - alreadyPaid - payNow)));
            }}
          >
            {t.payment.discounted}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPayNow(0)}>
            {t.session.payNoneQarza}
          </button>
        </div>

        <label className="grid gap-1 text-sm">
          {t.session.paidNow}
          <input
            className="input"
            type="number"
            min={0}
            max={due}
            value={payNow}
            onChange={(e) => {
              const next = Number.isFinite(Number(e.target.value)) ? Math.max(0, roundMoney(Number(e.target.value))) : 0;
              setPayNow(Math.min(due, next));
            }}
          />
        </label>

        {remainingAfter > 0 ? (
          <p className="text-sm text-[#d4af37]">
            {t.session.qarzaHint.replace("{amount}", money(remainingAfter))}
          </p>
        ) : (
          <p className="text-sm" style={{ color: "var(--muted)" }}>{t.session.fullyPaidHint}</p>
        )}
      </div>

      <label className="grid gap-1 text-sm">
        {t.payment.method}
        <SelectField value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>{methodLabel(t, m)}</option>
          ))}
        </SelectField>
      </label>
    </FormDialog>
  );
}
