"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Check, Hash, X } from "lucide-react";
import {
  applyAdjustments,
  calculateBill,
  calculateBillFromDuration,
  durationMsFromAmount,
  formatDuration,
  minutesFromMs,
  roundMoney,
  type BillingMethod,
} from "@/lib/billing";
import { money } from "@/lib/format";
import { api } from "@/lib/client-api";
import { useI18n } from "@/i18n/provider";
import { SelectField } from "@/components/select-field";
import { NumberField } from "@/components/number-field";
import { Snackbar, type SnackbarState } from "@/components/snackbar";
import { LoadingButton } from "@/components/loading-button";
import { useToast } from "@/components/toast";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";
import { fromLocalInputValue, toLocalInputValue } from "@/lib/datetime-local";

type Customer = { id: string; name: string; phone?: string | null };
type Product = { id: string; name: string; price: number };
type SaleLine = { id?: string; total: number; quantity?: number; product?: { name: string } | null };
type SessionLite = {
  id: string;
  tableId?: string;
  startTime: string;
  hourlyRate: number;
  customer?: { name: string; phone?: string | null } | null;
  sales?: SaleLine[];
  status?: string;
  pausedAt?: string | null;
  pausedMs?: number;
};

/** Pending / partial — real name required (phone optional, helps match same person). */
function hasPendingName(name: string) {
  const n = name.trim();
  return Boolean(n && n !== "Walk-in");
}

function paymentMethodLabel(t: ReturnType<typeof useI18n>["t"], method: PaymentMethod): string {
  const map: Record<PaymentMethod, string> = {
    CASH: t.payment.cash,
    EASYPAISA: t.payment.easypaisa,
    JAZZCASH: t.payment.jazzcash,
    CARD: t.payment.card,
    BANK: t.payment.bank,
    OTHER: t.payment.other,
  };
  return map[method];
}

function PaymentMethodSelect({
  value,
  onChange,
}: {
  value: PaymentMethod;
  onChange: (v: PaymentMethod) => void;
}) {
  const { t } = useI18n();
  return (
    <label className="grid gap-1 text-sm mb-3">
      {t.payment.method}
      <SelectField value={value} onChange={(e) => onChange(e.target.value as PaymentMethod)}>
        {PAYMENT_METHODS.map((m) => (
          <option key={m} value={m}>{paymentMethodLabel(t, m)}</option>
        ))}
      </SelectField>
    </label>
  );
}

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
  const toast = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [useCustomStart, setUseCustomStart] = useState(false);
  const [startAt, setStartAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setCustomerId("");
    setName("");
    setPhone("");
    setUseCustomStart(false);
    setStartAt(toLocalInputValue(new Date()));
    setError("");
    setBusy(false);
    api<{ customers: Customer[] }>("/api/customers").then((d) => setCustomers(d.customers));
  }, [open]);

  if (!open) return null;

  async function start() {
    setBusy(true);
    setError("");
    try {
      const parsed = useCustomStart ? fromLocalInputValue(startAt) : null;
      if (useCustomStart && !parsed) {
        setError("Invalid start time");
        return;
      }
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          action: "start",
          tableId,
          customerId: customerId || undefined,
          customerName: customerId ? undefined : name || undefined,
          customerPhone: phone || undefined,
          startTime: parsed ? parsed.toISOString() : undefined,
        }),
      });
      toast(t.common.started);
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.failed);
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
          <SelectField value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">{t.session.walkIn}</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </SelectField>
        </label>
        {!customerId && (
          <div className="grid gap-3 mb-3">
            <input className="input" placeholder={t.customer.name} value={name} onChange={(e) => setName(e.target.value)} />
            <input className="input" placeholder={t.customer.phone} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        )}
        <label className="flex items-center gap-2 text-sm mb-3">
          <input
            type="checkbox"
            checked={useCustomStart}
            onChange={(e) => {
              setUseCustomStart(e.target.checked);
              if (e.target.checked) setStartAt(toLocalInputValue(new Date()));
            }}
          />
          {t.session.startAtHint}
        </label>
        {useCustomStart && (
          <label className="grid gap-1 text-sm mb-4">
            {t.session.startAt}
            <input
              className="input"
              type="datetime-local"
              step="1"
              value={startAt}
              max={toLocalInputValue(new Date())}
              onChange={(e) => setStartAt(e.target.value)}
            />
          </label>
        )}
        {error && <p className="mb-3 text-sm text-[#c8102e]">{error}</p>}
        <div className="flex gap-2 justify-end">
          <LoadingButton className="btn-ghost" onClick={onClose}>{t.session.cancel}</LoadingButton>
          <LoadingButton className="btn-gold" loading={busy} onClick={start}>{t.table.start}</LoadingButton>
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
  tableName,
  onClose,
  onDone,
}: {
  open: boolean;
  session: SessionLite | null;
  method: BillingMethod;
  currency: string;
  tableName?: string;
  onClose: () => void;
  onDone: (closed: unknown) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [now, setNow] = useState(new Date());
  const [discount, setDiscount] = useState(0);
  const [paid, setPaid] = useState(0);
  const [reason, setReason] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<SaleLine[]>([]);
  const [manualName, setManualName] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [manualQty, setManualQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [snack, setSnack] = useState<SnackbarState>(null);
  const [liveStatus, setLiveStatus] = useState("ACTIVE");
  const [pausedAt, setPausedAt] = useState<string | null>(null);
  const [pausedMs, setPausedMs] = useState(0);
  const [closeCustomerName, setCloseCustomerName] = useState("");
  const [closeCustomerPhone, setCloseCustomerPhone] = useState("");
  const [debtBucket, setDebtBucket] = useState<"PENDING" | "QARZA">("PENDING");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const paidTouched = useRef(false);

  function showSnack(message: string) {
    setSnack({ message, id: Date.now() });
  }

  function itemAddedLabel(name: string) {
    return t.session.itemAdded.replace("{name}", name);
  }

  async function refreshSales(sessionId: string) {
    const d = await api<{ sessions: SessionLite[] }>("/api/sessions?status=ACTIVE");
    const live = d.sessions.find((s) => s.id === sessionId);
    setSales(live?.sales ?? []);
    if (live) {
      setLiveStatus(live.status ?? "ACTIVE");
      setPausedAt(live.pausedAt ?? null);
      setPausedMs(live.pausedMs ?? 0);
    }
    return live;
  }

  useEffect(() => {
    if (!open || !session) return;
    paidTouched.current = false;
    setDiscount(0);
    setReason("");
    setPayMethod("CASH");
    setManualName("");
    setManualPrice("");
    setManualQty(1);
    setCloseCustomerName(session.customer?.name && session.customer.name !== "Walk-in" ? session.customer.name : "");
    setCloseCustomerPhone(session.customer?.phone ?? "");
    setDebtBucket("PENDING");
    setSales(session.sales ?? []);
    setLiveStatus(session.status ?? "ACTIVE");
    setPausedAt(session.pausedAt ?? null);
    setPausedMs(session.pausedMs ?? 0);
    const id = setInterval(() => setNow(new Date()), 1000);
    api<{ products: Product[] }>("/api/products").then((d) => setProducts(d.products));
    refreshSales(session.id);
    return () => clearInterval(id);
  }, [open, session?.id]);

  const isPaused = liveStatus === "PAUSED" || !!pausedAt;

  const calc = useMemo(() => {
    if (!session) return null;
    return calculateBill(
      new Date(session.startTime),
      now,
      session.hourlyRate,
      method,
      pausedMs,
      isPaused && pausedAt ? new Date(pausedAt) : null,
    );
  }, [session, now, method, pausedMs, pausedAt, isPaused]);

  const extras = useMemo(
    () => sales.reduce((sum, line) => sum + Number(line.total || 0), 0),
    [sales],
  );

  const finalAmount = calc ? applyAdjustments(calc.automaticAmount, discount, 0) + extras : 0;
  const remaining = Math.max(0, finalAmount - paid);

  useEffect(() => {
    if (!open || !calc) return;
    if (!paidTouched.current) setPaid(finalAmount);
  }, [open, finalAmount, calc]);

  if (!open || !session || !calc) return null;

  async function addCatalogProduct(product: Product) {
    setAdding(true);
    try {
      await api("/api/products/sell", {
        method: "POST",
        body: JSON.stringify({ productId: product.id, sessionId: session!.id, quantity: 1 }),
      });
      await refreshSales(session!.id);
      showSnack(itemAddedLabel(product.name));
      onDone(null);
    } finally {
      setAdding(false);
    }
  }

  async function addManualItem() {
    const name = manualName.trim();
    const price = Number(manualPrice);
    const quantity = Math.max(1, Number(manualQty) || 1);
    if (!name || !Number.isFinite(price) || price < 0) return;
    setAdding(true);
    try {
      await api("/api/products/sell", {
        method: "POST",
        body: JSON.stringify({
          sessionId: session!.id,
          quantity,
          manualName: name,
          manualPrice: price,
        }),
      });
      setManualName("");
      setManualPrice("");
      setManualQty(1);
      await refreshSales(session!.id);
      showSnack(itemAddedLabel(name));
      onDone(null);
    } finally {
      setAdding(false);
    }
  }

  async function removeSale(saleId?: string) {
    if (!saleId) return;
    setRemovingId(saleId);
    try {
      await api("/api/products/sell", {
        method: "DELETE",
        body: JSON.stringify({ saleId }),
      });
      await refreshSales(session!.id);
      onDone(null);
    } catch (e) {
      showSnack(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setRemovingId(null);
    }
  }

  function setPaidAmount(value: number) {
    paidTouched.current = true;
    const next = Number.isFinite(value) ? Math.max(0, Math.min(finalAmount, roundMoney(value))) : 0;
    setPaid(next);
  }

  async function nextGame() {
    const payNow = Math.max(0, Math.min(finalAmount, roundMoney(paid)));
    const behind = Math.max(0, roundMoney(finalAmount - payNow));
    if (behind > 0 && !hasPendingName(closeCustomerName)) {
      showSnack(t.session.contactRequiredPending);
      return;
    }
    const ok = confirm(
      t.session.confirmNextGame.replace("{behind}", money(behind, currency)),
    );
    if (!ok) return;
    setBusy(true);
    try {
      const res = await api<{ session: unknown; loserBehind: number }>("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          action: "nextGame",
          sessionId: session!.id,
          discount,
          paidAmount: payNow,
          paymentMethod: payMethod,
          adjustmentReason: reason,
          customerName: closeCustomerName.trim() || undefined,
          customerPhone: closeCustomerPhone.trim() || undefined,
          debtBucket: behind > 0 ? "PENDING" : "NONE",
        }),
      });
      toast(
        t.session.nextGameStarted.replace(
          "{behind}",
          money(res.loserBehind ?? behind, currency),
        ),
      );
      onDone(res.session);
      onClose();
    } catch (e) {
      showSnack(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusy(false);
    }
  }

  const payPreview = Math.max(0, Math.min(finalAmount, roundMoney(paid)));
  const leftPreview = Math.max(0, roundMoney(finalAmount - payPreview));
  const needsName = leftPreview > 0;
  const canClose = !needsName || hasPendingName(closeCustomerName);
  const gameSubtotal = applyAdjustments(calc.automaticAmount, discount, 0);
  const playedMins = Math.max(0, Math.round(calc.durationMinutes));
  const displayTable = tableName || session.customer?.name || t.session.walkIn;

  async function closeWithPaid(payNowRaw: number, bucket: "PENDING" | "QARZA" | "NONE" = debtBucket) {
    const payNow = Math.max(0, Math.min(finalAmount, roundMoney(payNowRaw)));
    const left = Math.max(0, roundMoney(finalAmount - payNow));
    // Fully paid → Walk-in OK. Pending / partial → name required.
    if (left > 0 && !hasPendingName(closeCustomerName)) {
      showSnack(t.session.contactRequiredPending);
      return;
    }
    if (left > 0) {
      const ok = confirm(
        t.session.confirmQarza
          .replace("{paid}", money(payNow, currency))
          .replace("{pending}", money(left, currency)),
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await api<{ session: unknown }>("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          action: "close",
          sessionId: session!.id,
          discount,
          paidAmount: payNow,
          paymentMethod: payMethod,
          adjustmentReason: reason,
          customerName: closeCustomerName.trim() || undefined,
          customerPhone: closeCustomerPhone.trim() || undefined,
          debtBucket: left > 0 ? (bucket === "NONE" ? "PENDING" : bucket) : "NONE",
        }),
      });
      toast(
        left > 0
          ? bucket === "QARZA"
            ? t.session.sentToQarza
            : t.session.sentToPending
          : t.common.saved,
      );
      onDone(res.session);
      onClose();
    } catch (e) {
      showSnack(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop stop-sheet-backdrop" onClick={onClose}>
      <div className="stop-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <header className="stop-sheet__head">
          <div className="stop-sheet__head-main">
            <span className="stop-sheet__hash" aria-hidden>
              <Hash size={16} />
            </span>
            <div>
              <h3 className="stop-sheet__title">{t.session.stopGame}</h3>
              <p className="stop-sheet__subtitle">
                {displayTable.toUpperCase()} · {money(session.hourlyRate, currency)}{t.table.perHour}
                {isPaused ? ` · ${t.table.paused}` : ""}
              </p>
            </div>
          </div>
          <button type="button" className="stop-sheet__close" onClick={onClose} aria-label={t.common.close}>
            <X size={18} />
          </button>
        </header>

        <div className="stop-sheet__scroll">
          <div className="stop-sheet__timer-row">
            <div>
              <div className="stop-sheet__label">{t.session.sessionTime}</div>
              <div className="stop-sheet__timer">{formatDuration(calc.durationMs)}</div>
              <div className="stop-sheet__timer-meta">
                {format(new Date(session.startTime), "hh:mm a")} → {format(now, "hh:mm a")}
              </div>
            </div>
          </div>

          <div className="stop-sheet__section-label">{t.session.gameBill}</div>
          <div className="stop-card">
            <div className="stop-row">
              <span>{t.session.basePrice}</span>
              <strong>{money(session.hourlyRate, currency)}{t.table.perHour}</strong>
            </div>
            <div className="stop-row">
              <span>{t.session.playedMinutes}</span>
              <strong>{playedMins} min</strong>
            </div>
            <div className="stop-row">
              <span>{t.session.gameAmount}</span>
              <strong>{money(calc.automaticAmount, currency)}</strong>
            </div>
            <div className="stop-row stop-row--input">
              <span>{t.session.gameDiscount}</span>
              <div className="stop-discount">
                <NumberField
                  min={0}
                  step="1"
                  className="input stop-discount__input"
                  value={discount}
                  onChange={(n) => setDiscount(Math.max(0, n))}
                />
                <span className="stop-discount__neg">- {money(discount, currency)}</span>
              </div>
            </div>
            <label className="stop-notes">
              <span className="stop-sheet__label">{t.session.reason}</span>
              <input
                className="input stop-sheet__field"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="—"
              />
            </label>
            <div className="stop-row stop-row--total">
              <span>{t.session.gameSubtotal}</span>
              <strong>{money(gameSubtotal, currency)}</strong>
            </div>
          </div>

          <div className="stop-sheet__section-label">{t.session.tabItems}</div>
          <div className="stop-card">
            {sales.length === 0 ? (
              <p className="stop-empty">{t.common.noData}</p>
            ) : (
              sales.map((line, i) => (
                <div key={line.id ?? `${line.product?.name}-${i}`} className="stop-row stop-row--item">
                  <span className="stop-item-name">
                    {line.product?.name ?? "Item"}
                    <span className="stop-qty">x {line.quantity ?? 1}</span>
                  </span>
                  <span className="stop-item-right">
                    <strong>{money(line.total, currency)}</strong>
                    {line.id ? (
                      <button
                        type="button"
                        className="stop-remove"
                        disabled={removingId === line.id}
                        onClick={() => removeSale(line.id)}
                      >
                        <X size={14} />
                      </button>
                    ) : null}
                  </span>
                </div>
              ))
            )}
            <div className="stop-add-products">
              <div className="flex flex-wrap gap-2">
                {products.slice(0, 8).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="stop-chip"
                    disabled={adding}
                    onClick={() => addCatalogProduct(p)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-[1fr_5.5rem_auto] gap-2 mt-2">
                <input
                  className="input stop-sheet__field"
                  placeholder={t.session.itemName}
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                />
                <input
                  className="input stop-sheet__field"
                  type="text"
                  inputMode="decimal"
                  placeholder={t.session.itemPrice}
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                />
                <LoadingButton
                  className="btn-felt !min-h-10"
                  loading={adding}
                  disabled={!manualName.trim() || manualPrice === ""}
                  onClick={addManualItem}
                >
                  +
                </LoadingButton>
              </div>
            </div>
            <div className="stop-row stop-row--total">
              <span>{t.session.tabSubtotal}</span>
              <strong>{money(extras, currency)}</strong>
            </div>
          </div>

          <div className="stop-card stop-card--due">
            <span>{t.session.totalDue}</span>
            <strong>{money(finalAmount, currency)}</strong>
          </div>

          <div className="stop-card grid gap-3">
            <div className="grid sm:grid-cols-2 gap-2">
              <label className="grid gap-1 text-sm">
                <span className="stop-sheet__label">
                  {t.customer.name}
                  {needsName ? " *" : ""}
                </span>
                <input
                  className="input stop-sheet__field"
                  value={closeCustomerName}
                  onChange={(e) => setCloseCustomerName(e.target.value)}
                  placeholder={needsName ? t.customer.name : t.session.walkIn}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="stop-sheet__label">{t.customer.phone}</span>
                <input
                  className="input stop-sheet__field"
                  value={closeCustomerPhone}
                  onChange={(e) => setCloseCustomerPhone(e.target.value)}
                  placeholder="03xxxxxxxxx"
                />
              </label>
            </div>
            {needsName && !hasPendingName(closeCustomerName) ? (
              <p className="text-sm text-[#ff7b8a]">{t.session.contactHint}</p>
            ) : !needsName ? (
              <p className="text-xs" style={{ color: "var(--muted)" }}>{t.session.walkInPaidHint}</p>
            ) : null}

            <label className="grid gap-1 text-sm">
              <span className="stop-sheet__label">{t.session.collectAmount}</span>
              <div className="stop-collect">
                <NumberField
                  min={0}
                  max={finalAmount}
                  className="input stop-sheet__field"
                  value={paid}
                  onChange={(n) => setPaidAmount(n)}
                />
                <span className="stop-collect__cur">{currency}</span>
                <button type="button" className="stop-max" onClick={() => setPaidAmount(finalAmount)}>
                  {t.session.maxPay}
                </button>
              </div>
            </label>

            {remaining > 0 ? (
              <label className="grid gap-1 text-sm">
                <span className="stop-sheet__label">{t.session.placeRemainder}</span>
                <SelectField
                  value={debtBucket}
                  onChange={(e) => setDebtBucket(e.target.value as "PENDING" | "QARZA")}
                >
                  <option value="PENDING">{t.session.placePending}</option>
                  <option value="QARZA">{t.session.placeQarza}</option>
                </SelectField>
              </label>
            ) : null}

            {paid > 0 ? <PaymentMethodSelect value={payMethod} onChange={setPayMethod} /> : null}
          </div>
        </div>

        <footer className="stop-sheet__footer">
          <LoadingButton
            className="stop-pay"
            loading={busy}
            disabled={!canClose}
            onClick={() => closeWithPaid(paid >= finalAmount ? finalAmount : paid, debtBucket)}
          >
            <Check size={18} />
            {t.session.payNow} · {money(Math.min(paid, finalAmount) || finalAmount, currency)}
          </LoadingButton>
          <button
            type="button"
            className="stop-pending-link"
            disabled={busy || !hasPendingName(closeCustomerName)}
            onClick={() => closeWithPaid(0, "PENDING")}
          >
            {t.session.savePending}
          </button>
          <LoadingButton
            className="btn-ghost stop-next"
            loading={busy}
            disabled={busy || (leftPreview > 0 && !hasPendingName(closeCustomerName))}
            onClick={nextGame}
          >
            {t.session.nextGame}
          </LoadingButton>
        </footer>
      </div>
      <Snackbar snack={snack} onClose={() => setSnack(null)} />
    </div>
  );
}

export function ManualSessionModal({
  open,
  onClose,
  onDone,
  mode = "past",
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  mode?: "past" | "payment";
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [tables, setTables] = useState<Array<{ id: string; name: string; hourlyRate: number }>>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [tableId, setTableId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [billAmount, setBillAmount] = useState(0);
  const [paid, setPaid] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [debtBucket, setDebtBucket] = useState<"PENDING" | "QARZA">("PENDING");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [currency, setCurrency] = useState("Rs.");
  const [billingMethod, setBillingMethod] = useState<BillingMethod>("PER_MINUTE");
  const [error, setError] = useState("");
  const [amountPinned, setAmountPinned] = useState(false);
  const paidTouched = useRef(false);

  useEffect(() => {
    if (!open) return;
    paidTouched.current = false;
    setAmountPinned(false);
    const now = new Date();
    const hourAgo = new Date(now.getTime() - 60 * 60_000);
    setStartAt(toLocalInputValue(hourAgo));
    setEndAt(toLocalInputValue(now));
    setMinutes(60);
    setBillAmount(0);
    setCustomerId("");
    setName("");
    setPhone("");
    setPaid(0);
    setDiscount(0);
    setReason("");
    setDebtBucket("PENDING");
    setPayMethod("CASH");
    setNotes("");
    setError("");
    Promise.all([
      api<{ tables: Array<{ id: string; name: string; hourlyRate: number }> }>("/api/tables"),
      api<{ customers: Customer[] }>("/api/customers"),
      api<{ settings: { currency: string; billingMethod: BillingMethod } }>("/api/settings"),
    ]).then(([tb, cu, st]) => {
      setTables(tb.tables);
      setTableId(tb.tables[0]?.id ?? "");
      setCustomers(cu.customers);
      setCurrency(st.settings.currency);
      setBillingMethod(st.settings.billingMethod);
    });
  }, [open]);

  const table = tables.find((x) => x.id === tableId);
  const startDate = fromLocalInputValue(startAt);
  const endDate = fromLocalInputValue(endAt);
  const durationMs =
    startDate && endDate && endDate > startDate
      ? endDate.getTime() - startDate.getTime()
      : Math.max(0, Math.round(minutes * 60_000));
  const preview =
    table && durationMs > 0
      ? calculateBillFromDuration(durationMs, table.hourlyRate, billingMethod)
      : null;
  const rateAmount = preview?.automaticAmount ?? 0;
  const baseAmount = amountPinned ? billAmount : rateAmount;
  const finalAmount = applyAdjustments(baseAmount, discount, 0);
  const remaining = Math.max(0, roundMoney(finalAmount - paid));

  useEffect(() => {
    if (!open || !table || amountPinned) return;
    const next = calculateBillFromDuration(durationMs, table.hourlyRate, billingMethod).automaticAmount;
    setBillAmount(next);
  }, [open, table, durationMs, billingMethod, amountPinned]);

  useEffect(() => {
    if (!open || (!preview && !amountPinned)) return;
    if (!paidTouched.current) setPaid(finalAmount);
  }, [open, finalAmount, preview, amountPinned]);

  function applyMinutesFromRange(start: Date, end: Date) {
    setMinutes(minutesFromMs(end.getTime() - start.getTime()));
  }

  function onStartChange(value: string) {
    setAmountPinned(false);
    setStartAt(value);
    const start = fromLocalInputValue(value);
    const end = fromLocalInputValue(endAt);
    if (start && end && end > start) {
      applyMinutesFromRange(start, end);
    } else if (start) {
      const nextEnd = new Date(start.getTime() + Math.max(0, minutes) * 60_000);
      setEndAt(toLocalInputValue(nextEnd));
    }
  }

  function onEndChange(value: string) {
    setAmountPinned(false);
    setEndAt(value);
    const start = fromLocalInputValue(startAt);
    const end = fromLocalInputValue(value);
    if (start && end && end > start) {
      applyMinutesFromRange(start, end);
    }
  }

  function onMinutesChange(value: number) {
    const next = Math.max(0, Number.isFinite(value) ? value : 0);
    setAmountPinned(false);
    setMinutes(next);
    const start = fromLocalInputValue(startAt) ?? new Date();
    if (!fromLocalInputValue(startAt)) setStartAt(toLocalInputValue(start));
    setEndAt(toLocalInputValue(new Date(start.getTime() + Math.round(next * 60_000))));
  }

  function onAmountChange(value: number) {
    if (!table) return;
    const next = Math.max(0, Number.isFinite(value) ? roundMoney(value) : 0);
    setAmountPinned(true);
    setBillAmount(next);
    const ms = durationMsFromAmount(next, table.hourlyRate, billingMethod);
    setMinutes(minutesFromMs(ms));
    const start = fromLocalInputValue(startAt) ?? new Date();
    if (!fromLocalInputValue(startAt)) setStartAt(toLocalInputValue(start));
    setEndAt(toLocalInputValue(new Date(start.getTime() + ms)));
  }

  if (!open) return null;

  async function save() {
    if (!startDate || !endDate || !tableId) return;
    if (durationMs <= 0 && baseAmount <= 0) return;
    if (endDate <= startDate) {
      setError("End time must be after start time");
      return;
    }
    const selected = customers.find((c) => c.id === customerId);
    const contactName = customerId ? selected?.name ?? "" : name;
    if (remaining > 0 && !hasPendingName(contactName)) {
      setError(t.session.contactRequiredPending);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          action: "manual",
          tableId,
          customerId: customerId || undefined,
          customerName: customerId ? undefined : name || undefined,
          customerPhone: phone || undefined,
          startTime: startDate.toISOString(),
          endTime: endDate.toISOString(),
          billAmount: baseAmount,
          discount,
          adjustmentReason: reason.trim() || undefined,
          paidAmount: paid,
          paymentMethod: payMethod,
          notes: notes || undefined,
          debtBucket: remaining > 0 ? debtBucket : "NONE",
        }),
      });
      toast(
        remaining > 0
          ? debtBucket === "QARZA"
            ? t.session.sentToQarza
            : t.session.sentToPending
          : t.common.saved,
      );
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "payment" ? t.session.addPayment : t.session.addPast;
  const hint = mode === "payment" ? t.session.addPaymentHint : t.session.addPastHint;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl font-bold mb-1">{title}</h3>
        <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>{hint}</p>

        <label className="grid gap-1 text-sm mb-3">
          {t.table.table}
          <SelectField value={tableId} onChange={(e) => setTableId(e.target.value)}>
            {tables.map((tb) => (
              <option key={tb.id} value={tb.id}>{tb.name} · {money(tb.hourlyRate, currency)}{t.table.perHour}</option>
            ))}
          </SelectField>
        </label>

        <label className="grid gap-1 text-sm mb-3">
          {t.session.selectCustomer}
          <SelectField value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">{t.session.walkIn}</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </SelectField>
        </label>
        {!customerId && (
          <div className="grid gap-3 mb-3">
            <input
              className="input"
              placeholder={`${t.customer.name}${remaining > 0 ? " *" : ` (${t.session.walkIn})`}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              className="input"
              placeholder={t.customer.phone}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            {remaining > 0 ? (
              <p className="text-xs text-[#c8102e]">{t.session.contactRequiredPending}</p>
            ) : (
              <p className="text-xs" style={{ color: "var(--muted)" }}>{t.session.walkInPaidHint}</p>
            )}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3 mb-3">
          <label className="grid gap-1 text-sm">
            {t.session.startAt}
            <input
              className="input"
              type="datetime-local"
              step="1"
              value={startAt}
              onChange={(e) => onStartChange(e.target.value)}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {t.session.endAt}
            <input
              className="input"
              type="datetime-local"
              step="1"
              value={endAt}
              onChange={(e) => onEndChange(e.target.value)}
            />
          </label>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 mb-3">
          <label className="grid gap-1 text-sm">
            {t.session.playMinutes}
            <NumberField
              min={0}
              step="0.01"
              value={minutes}
              onChange={(n) => onMinutesChange(n)}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {t.session.billAmount}
            <NumberField
              min={0}
              step="1"
              value={billAmount}
              onChange={(n) => onAmountChange(n)}
            />
          </label>
        </div>

        {(preview || amountPinned) && (
          <div className="grid grid-cols-2 gap-3 mb-3 text-sm">
            <div className="kpi">
              {t.table.duration}
              <div className="font-bold tabular-nums">{formatDuration(durationMs)}</div>
              <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                HH:MM:SS
              </div>
            </div>
            <div className="kpi">
              {t.session.final}
              <div className="font-bold tabular-nums">{money(finalAmount, currency)}</div>
              {amountPinned ? (
                <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Exact amount
                </div>
              ) : null}
            </div>
          </div>
        )}

        <label className="grid gap-1 text-sm mb-3">
          {t.session.discount}
          <NumberField min={0} value={discount} onChange={(n) => setDiscount(Math.max(0, n))} />
        </label>
        {discount > 0 ? (
          <label className="grid gap-1 text-sm mb-3">
            {t.session.reason}
            <input
              className="input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Customer discount"
            />
          </label>
        ) : null}
        <label className="grid gap-1 text-sm mb-3">
          {t.session.paidNow}
          <NumberField
            min={0}
            value={paid}
            onChange={(n) => {
              paidTouched.current = true;
              setPaid(Math.max(0, n));
            }}
          />
        </label>
        {paid > 0 && <PaymentMethodSelect value={payMethod} onChange={setPayMethod} />}

        {remaining > 0 ? (
          <label className="grid gap-1 text-sm mb-3">
            {t.session.placeRemainder}
            <SelectField
              value={debtBucket}
              onChange={(e) => setDebtBucket(e.target.value as "PENDING" | "QARZA")}
            >
              <option value="PENDING">{t.session.placePending}</option>
              <option value="QARZA">{t.session.placeQarza}</option>
            </SelectField>
          </label>
        ) : (
          <p className="text-sm mb-3" style={{ color: "var(--muted)" }}>{t.session.placePaid}</p>
        )}

        <label className="grid gap-1 text-sm mb-4">
          {t.session.notes}
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        {error && <p className="mb-3 text-sm text-[#c8102e]">{error}</p>}

        <div className="flex gap-2 justify-end">
          <LoadingButton className="btn-ghost" onClick={onClose}>{t.session.cancel}</LoadingButton>
          <LoadingButton
            className="btn-gold"
            loading={busy}
            disabled={durationMs <= 0 && baseAmount <= 0}
            onClick={save}
          >
            {title}
          </LoadingButton>
        </div>
      </div>
    </div>
  );
}
