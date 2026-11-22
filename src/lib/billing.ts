export type BillingMethod = "PER_MINUTE" | "PER_15" | "PER_30" | "PER_HOUR";

export function roundMoney(value: number): number {
  return Math.round(value);
}

export function billedMinutes(durationMinutes: number, method: BillingMethod): number {
  if (durationMinutes <= 0) return 0;
  switch (method) {
    case "PER_MINUTE":
      return durationMinutes;
    case "PER_15":
      return Math.ceil(durationMinutes / 15) * 15;
    case "PER_30":
      return Math.ceil(durationMinutes / 30) * 30;
    case "PER_HOUR":
      return Math.ceil(durationMinutes / 60) * 60;
    default:
      return durationMinutes;
  }
}

/** Elapsed play time excluding pauses. If currently paused, freezes at pausedAt. */
export function sessionElapsedMs(
  startTime: Date,
  now: Date,
  pausedMs = 0,
  pausedAt: Date | null = null,
): number {
  const endMs = pausedAt ? pausedAt.getTime() : now.getTime();
  return Math.max(0, endMs - startTime.getTime() - pausedMs);
}

export function calculateBillFromDuration(
  durationMs: number,
  hourlyRate: number,
  method: BillingMethod,
): {
  durationMs: number;
  durationMinutes: number;
  billedMinutes: number;
  automaticAmount: number;
} {
  const safeMs = Math.max(0, durationMs);
  const durationMinutes = safeMs / 60_000;
  const billed = billedMinutes(durationMinutes, method);
  // Round only at the end so fractional minutes (seconds) map back to the typed amount
  const automaticAmount = roundMoney((billed * hourlyRate) / 60);
  return { durationMs: safeMs, durationMinutes, billedMinutes: billed, automaticAmount };
}

export function calculateBill(
  startTime: Date,
  endTime: Date,
  hourlyRate: number,
  method: BillingMethod,
  pausedMs = 0,
  pausedAt: Date | null = null,
): {
  durationMs: number;
  durationMinutes: number;
  billedMinutes: number;
  automaticAmount: number;
} {
  const durationMs = sessionElapsedMs(startTime, endTime, pausedMs, pausedAt);
  return calculateBillFromDuration(durationMs, hourlyRate, method);
}

/** Inverse: amount → play duration (ms). Exact seconds so Rs.470 stays Rs.470. */
export function durationMsFromAmount(
  amount: number,
  hourlyRate: number,
  method: BillingMethod,
): number {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(hourlyRate) || hourlyRate <= 0) {
    return 0;
  }
  const exactMs = (amount / hourlyRate) * 3_600_000;
  switch (method) {
    case "PER_15": {
      const blocks = Math.max(1, Math.round(exactMs / (15 * 60_000)));
      return blocks * 15 * 60_000;
    }
    case "PER_30": {
      const blocks = Math.max(1, Math.round(exactMs / (30 * 60_000)));
      return blocks * 30 * 60_000;
    }
    case "PER_HOUR": {
      const blocks = Math.max(1, Math.round(exactMs / 3_600_000));
      return blocks * 3_600_000;
    }
    case "PER_MINUTE":
    default:
      // Keep millisecond precision — do not snap to whole minutes
      return Math.max(0, Math.round(exactMs));
  }
}

/** Minutes with second precision for UI (e.g. 56.4). */
export function minutesFromMs(ms: number, digits = 2): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  const factor = 10 ** digits;
  return Math.round((ms / 60_000) * factor) / factor;
}

export function applyAdjustments(
  automaticAmount: number,
  discount: number,
  manualAdjustment: number,
): number {
  return roundMoney(Math.max(0, automaticAmount - discount + manualAdjustment));
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function formatDurationHuman(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function paymentStatusFromAmounts(
  finalAmount: number,
  paidAmount: number,
  discount: number,
): "PAID" | "UNPAID" | "PARTIAL" | "DISCOUNTED" {
  const pending = roundMoney(Math.max(0, finalAmount - paidAmount));
  if (paidAmount <= 0 && finalAmount > 0) {
    return discount > 0 && finalAmount < automaticOrFinal(finalAmount, discount)
      ? "UNPAID"
      : "UNPAID";
  }
  if (pending <= 0) {
    return discount > 0 ? "DISCOUNTED" : "PAID";
  }
  if (paidAmount > 0) return "PARTIAL";
  return "UNPAID";
}

function automaticOrFinal(finalAmount: number, discount: number) {
  return finalAmount + discount;
}

export function derivePaymentStatus(
  finalAmount: number,
  paidAmount: number,
  discount: number,
): "PAID" | "UNPAID" | "PARTIAL" | "DISCOUNTED" {
  const pending = roundMoney(Math.max(0, finalAmount - paidAmount));
  if (pending <= 0 && paidAmount > 0) {
    return discount > 0 ? "DISCOUNTED" : "PAID";
  }
  if (pending <= 0 && finalAmount === 0) return "PAID";
  if (paidAmount > 0 && pending > 0) return "PARTIAL";
  return "UNPAID";
}
