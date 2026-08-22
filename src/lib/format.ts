export function money(amount: number, currency = "Rs.") {
  const n = Number.isFinite(amount) ? amount : 0;
  return `${currency}${n.toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;
}

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}
