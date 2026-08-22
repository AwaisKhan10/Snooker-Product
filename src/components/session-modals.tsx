"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { applyAdjustments, calculateBill, formatDuration, type BillingMethod } from "@/lib/billing";
import { money } from "@/lib/format";
import { api } from "@/lib/client-api";
import { useI18n } from "@/i18n/provider";

type Customer = { id: string; name: string; phone?: string | null };
type Product = { id: string; name: string; price: number };
type SessionLite = {
  id: string;
  tableId?: string;
  startTime: string;
  hourlyRate: number;
  customer?: { name: string } | null;
  sales?: Array<{ total: number; product?: { name: string }; quantity?: number }>;
};

export function StartModal({
  open,
  tableName,
  tableId,
  onClose,
  onDone,
}: {
  open: boolean;
  tableName: string;
  tableId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    api<{ customers: Customer[] }>("/api/customers").then((d) => setCustomers(d.customers));
  }, [open]);

  if (!open) return null;

  async function start() {
    setBusy(true);
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          action: "start",
          tableId,
          customerId: customerId || undefined,
          customerName: customerId ? undefined : name || undefined,
          customerPhone: phone || undefined,
        }),
      });
      onDone();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl font-bold mb-4">{t.session.startSession} · {tableName}</h3>
        <label className="grid gap-1 text-sm mb-3">
          {t.session.selectCustomer}
          <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">{t.session.walkIn}</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        {!customerId && (
          <div className="grid gap-3 mb-3">
            <input className="input" placeholder={t.customer.name} value={name} onChange={(e) => setName(e.target.value)} />
            <input className="input" placeholder={t.customer.phone} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        )}
        <div className="flex gap-2 justify-end">
          <button className="btn btn-ghost" onClick={onClose}>{t.session.cancel}</button>
          <button className="btn btn-gold" disabled={busy} onClick={start}>{t.table.start}</button>
        </div>
      </div>
    </div>
  );
}

export function StopModal({
  open,
  session,
  method,
  currency,
  onClose,
  onDone,
}: {
  open: boolean;
  session: SessionLite | null;
  method: BillingMethod;
  currency: string;
  onClose: () => void;
  onDone: (closed: unknown) => void;
}) {
  const { t } = useI18n();
  const [now, setNow] = useState(new Date());
  const [discount, setDiscount] = useState(0);
  const [paid, setPaid] = useState(0);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    api<{ products: Product[] }>("/api/products").then((d) => setProducts(d.products));
    return () => clearInterval(id);
  }, [open]);

  const extras = session?.sales?.reduce((s, x) => s + x.total, 0) ?? 0;
  const calc = useMemo(() => {
    if (!session) return null;
    return calculateBill(new Date(session.startTime), now, session.hourlyRate, method);
  }, [session, now, method]);

  useEffect(() => {
    if (!open || !session) return;
    const opening = calculateBill(new Date(session.startTime), new Date(), session.hourlyRate, method);
    const extra = session.sales?.reduce((s, x) => s + x.total, 0) ?? 0;
    setDiscount(0);
    setReason("");
    setPaid(opening.automaticAmount + extra);
  }, [open, session?.id, method]);

  if (!open || !session || !calc) return null;
  const finalAmount = applyAdjustments(calc.automaticAmount, discount, 0) + extras;
  const remaining = Math.max(0, finalAmount - paid);

  async function addProduct(productId: string) {
    await api("/api/products/sell", {
      method: "POST",
      body: JSON.stringify({ productId, sessionId: session!.id, quantity: 1 }),
    });
    onDone(null);
  }

  async function close() {
    setBusy(true);
    try {
      const res = await api<{ session: unknown }>("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          action: "close",
          sessionId: session!.id,
          discount,
          paidAmount: paid,
          adjustmentReason: reason,
        }),
      });
      onDone(res.session);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl font-bold mb-1">{t.session.stopSession}</h3>
        <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>
          {session.customer?.name ?? t.session.walkIn} · {format(new Date(session.startTime), "hh:mm a")} → {format(now, "hh:mm a")}
        </p>
        <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
          <div className="kpi">{t.table.duration}<div className="text-lg font-bold">{formatDuration(calc.durationMs)}</div></div>
          <div className="kpi">{t.session.autoBill}<div className="text-lg font-bold">{money(calc.automaticAmount, currency)}</div></div>
        </div>
        <label className="grid gap-1 text-sm mb-3">
          {t.session.discount}
          <input className="input" type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
        </label>
        <label className="grid gap-1 text-sm mb-3">
          {t.session.reason}
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Customer discount" />
        </label>
        <div className="mb-3">
          <div className="text-sm mb-2">{t.session.products}</div>
          <div className="flex flex-wrap gap-2">
            {products.map((p) => (
              <button key={p.id} className="btn btn-ghost" onClick={() => addProduct(p.id)}>
                {p.name} {money(p.price, currency)}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 mb-3 text-sm">
          <div>{t.session.snookerCharges}: {money(calc.automaticAmount, currency)}</div>
          <div>{t.session.products}: {money(extras, currency)}</div>
          <div className="font-bold">{t.session.final}: {money(finalAmount, currency)}</div>
          <div>{t.session.remaining}: {money(remaining, currency)}</div>
        </div>
        <label className="grid gap-1 text-sm mb-4">
          {t.session.paid}
          <input className="input" type="number" value={paid} onChange={(e) => setPaid(Number(e.target.value))} />
        </label>
        <div className="flex gap-2 justify-end">
          <button className="btn btn-ghost" onClick={onClose}>{t.session.cancel}</button>
          <button className="btn btn-danger" disabled={busy} onClick={close}>{t.session.close}</button>
        </div>
      </div>
    </div>
  );
}
