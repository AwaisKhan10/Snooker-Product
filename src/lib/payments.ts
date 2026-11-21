export const PAYMENT_METHODS = [
  "CASH",
  "EASYPAISA",
  "JAZZCASH",
  "CARD",
  "BANK",
  "OTHER",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function normalizePaymentMethod(value: unknown): PaymentMethod {
  const raw = String(value || "CASH").toUpperCase();
  return (PAYMENT_METHODS as readonly string[]).includes(raw)
    ? (raw as PaymentMethod)
    : "CASH";
}
