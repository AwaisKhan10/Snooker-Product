import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  subDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  eachHourOfInterval,
  eachMonthOfInterval,
  format,
} from "date-fns";

export type DatePreset = "today" | "yesterday" | "week" | "month" | "year" | "custom";
export type PeriodMode = "weekday" | "month" | "year" | "time";

export const WEEKDAY_KEYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

/** Monday-first weekday key from a Date (`getDay()` Sunday=0). */
export function weekdayKey(d: Date): WeekdayKey {
  const sunFirst = d.getDay();
  const monFirst = sunFirst === 0 ? 6 : sunFirst - 1;
  return WEEKDAY_KEYS[monFirst]!;
}

export const MONTH_KEYS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
] as const;

export type MonthKey = (typeof MONTH_KEYS)[number];

export function monthKey(d: Date): MonthKey {
  return MONTH_KEYS[d.getMonth()]!;
}

/** How the reports period strip should bucket for a preset / range. */
export function periodModeFor(preset: DatePreset, _from?: Date, _to?: Date): PeriodMode {
  if (preset === "month") return "month";
  if (preset === "year") return "year";
  if (preset === "custom") return "time";
  return "weekday";
}

export type PeriodBucketSeed = { key: string; label: string };

/** Empty bucket list for the period strip (labels are English defaults; UI may re-label). */
export function periodBucketSeeds(
  mode: PeriodMode,
  from: Date,
  to: Date,
  now = new Date(),
): PeriodBucketSeed[] {
  if (mode === "weekday") {
    return WEEKDAY_KEYS.map((key) => ({
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
    }));
  }
  if (mode === "month") {
    return MONTH_KEYS.map((key, i) => ({
      key,
      label: format(new Date(2020, i, 1), "MMM"),
    }));
  }
  if (mode === "year") {
    const endYear = Math.max(to.getFullYear(), now.getFullYear());
    const startYear = Math.min(from.getFullYear(), endYear - 4);
    const years: PeriodBucketSeed[] = [];
    for (let y = startYear; y <= endYear; y++) {
      years.push({ key: String(y), label: String(y) });
    }
    return years;
  }
  // custom — time-wise
  const days = Math.max(1, differenceInCalendarDays(to, from) + 1);
  if (days <= 2) {
    const hours = eachHourOfInterval({ start: from, end: to });
    const seen = new Set<string>();
    const out: PeriodBucketSeed[] = [];
    for (const h of hours) {
      const key = format(h, "yyyy-MM-dd-HH");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ key, label: format(h, "dd MMM ha") });
    }
    return out.length ? out : [{ key: format(from, "yyyy-MM-dd-HH"), label: format(from, "dd MMM ha") }];
  }
  if (days <= 45) {
    return eachDayOfInterval({ start: startOfDay(from), end: startOfDay(to) }).map((d) => ({
      key: format(d, "yyyy-MM-dd"),
      label: format(d, "dd MMM"),
    }));
  }
  return eachMonthOfInterval({ start: startOfMonth(from), end: startOfMonth(to) }).map((d) => ({
    key: format(d, "yyyy-MM"),
    label: format(d, "MMM yyyy"),
  }));
}

export function periodBucketKey(mode: PeriodMode, d: Date, from: Date, to: Date): string {
  if (mode === "weekday") return weekdayKey(d);
  if (mode === "month") return monthKey(d);
  if (mode === "year") return String(d.getFullYear());
  const days = Math.max(1, differenceInCalendarDays(to, from) + 1);
  if (days <= 2) return format(d, "yyyy-MM-dd-HH");
  if (days <= 45) return format(d, "yyyy-MM-dd");
  return format(d, "yyyy-MM");
}

export function rangeFromPreset(
  preset: DatePreset,
  from?: Date,
  to?: Date,
  now = new Date(),
) {
  switch (preset) {
    case "today":
      return { from: startOfDay(now), to: endOfDay(now) };
    case "yesterday": {
      const y = subDays(now, 1);
      return { from: startOfDay(y), to: endOfDay(y) };
    }
    case "week":
      return {
        from: startOfWeek(now, { weekStartsOn: 1 }),
        to: endOfWeek(now, { weekStartsOn: 1 }),
      };
    case "month":
      return { from: startOfMonth(now), to: endOfMonth(now) };
    case "year":
      return { from: startOfYear(now), to: endOfYear(now) };
    case "custom":
      return {
        from: from ? new Date(from) : startOfDay(now),
        to: to ? new Date(to) : endOfDay(now),
      };
  }
}

/** `datetime-local` input value in local timezone. */
export function toDateTimeLocalValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function hourBucketLabel(hour: number) {
  if (hour >= 12 && hour < 15) return "12 PM – 3 PM";
  if (hour >= 15 && hour < 18) return "3 PM – 6 PM";
  if (hour >= 18 && hour < 21) return "6 PM – 9 PM";
  if (hour >= 21 || hour < 0) return "9 PM – 12 AM";
  return "Other";
}

export function peakBand(hour: number): "Low" | "Medium" | "High" | "Very High" {
  if (hour >= 21 || hour < 1) return "Very High";
  if (hour >= 18) return "High";
  if (hour >= 15) return "Medium";
  if (hour >= 12) return "Low";
  return "Low";
}
