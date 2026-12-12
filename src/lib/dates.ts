import {
  startOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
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
  if (mode === "weekday") return clubWeekdayKey(d);
  if (mode === "month") {
    const { month } = clubBusinessDateParts(d);
    return MONTH_KEYS[month - 1]!;
  }
  if (mode === "year") return String(clubBusinessDateParts(d).year);
  const days = Math.max(1, differenceInCalendarDays(to, from) + 1);
  if (days <= 2) return format(d, "yyyy-MM-dd-HH");
  if (days <= 45) return clubDayKey(d);
  const { year, month } = clubBusinessDateParts(d);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Club floor timezone (Peshawar). PKT has no DST — fixed UTC+5. */
export const CLUB_TIMEZONE = "Asia/Karachi";
const CLUB_UTC_OFFSET_MS = 5 * 60 * 60 * 1000;

/**
 * Club business day rolls at 06:00 Pakistan time (not midnight).
 * 12:00 AM – 5:59 AM still counts as the previous date.
 */
export const CLUB_DAY_START_HOUR = 6;

/** Clock parts in the club timezone (includes hour). */
export function clubDateParts(d = new Date(), timeZone = CLUB_TIMEZONE) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    fmt
      .formatToParts(d)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** Business-day Y-M-D (shifts back one calendar day before 06:00). */
export function clubBusinessDateParts(d = new Date(), timeZone = CLUB_TIMEZONE) {
  const p = clubDateParts(d, timeZone);
  if (p.hour >= CLUB_DAY_START_HOUR) {
    return { year: p.year, month: p.month, day: p.day };
  }
  // Before 6 AM → still previous business date
  const prev = new Date(Date.UTC(p.year, p.month - 1, p.day) - 86_400_000);
  return {
    year: prev.getUTCFullYear(),
    month: prev.getUTCMonth() + 1,
    day: prev.getUTCDate(),
  };
}

/** YYYY-MM-DD key for the club business day (6 AM rollover). */
export function clubDayKey(d: Date | string, timeZone = CLUB_TIMEZONE) {
  const date = typeof d === "string" ? new Date(d) : d;
  const { year, month, day } = clubBusinessDateParts(date, timeZone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Weekday of the club business day (for reports). */
export function clubWeekdayKey(d: Date | string, timeZone = CLUB_TIMEZONE): WeekdayKey {
  const date = typeof d === "string" ? new Date(d) : d;
  const { year, month, day } = clubBusinessDateParts(date, timeZone);
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const sunFirst = noonUtc.getUTCDay();
  const monFirst = sunFirst === 0 ? 6 : sunFirst - 1;
  return WEEKDAY_KEYS[monFirst]!;
}

/** Start of club business day = 06:00 Asia/Karachi on that business date. */
export function startOfClubDay(d = new Date(), timeZone = CLUB_TIMEZONE) {
  const { year, month, day } = clubBusinessDateParts(d, timeZone);
  // 06:00 PKT = 01:00 UTC same calendar date
  return new Date(Date.UTC(year, month - 1, day, CLUB_DAY_START_HOUR, 0, 0, 0) - CLUB_UTC_OFFSET_MS);
}

/** End of club business day = next day 05:59:59.999 PKT. */
export function endOfClubDay(d = new Date(), timeZone = CLUB_TIMEZONE) {
  return new Date(startOfClubDay(d, timeZone).getTime() + 86_400_000 - 1);
}

/** True if timestamp falls in the current club business day (after last 6 AM). */
export function isClubToday(isoOrDate: string | Date, now = new Date()) {
  const t = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  const ms = t.getTime();
  return ms >= startOfClubDay(now).getTime() && ms <= endOfClubDay(now).getTime();
}

export function rangeFromPreset(
  preset: DatePreset,
  from?: Date,
  to?: Date,
  now = new Date(),
) {
  switch (preset) {
    case "today":
      return { from: startOfClubDay(now), to: endOfClubDay(now) };
    case "yesterday": {
      const y = subDays(startOfClubDay(now), 1);
      return { from: startOfClubDay(y), to: endOfClubDay(y) };
    }
    case "week": {
      // Monday-start week using business date (6 AM rule)
      const biz = clubBusinessDateParts(now);
      const localNoon = new Date(Date.UTC(biz.year, biz.month - 1, biz.day, 7, 0, 0));
      const mon = startOfWeek(localNoon, { weekStartsOn: 1 });
      const sun = endOfWeek(localNoon, { weekStartsOn: 1 });
      return { from: startOfClubDay(mon), to: endOfClubDay(sun) };
    }
    case "month": {
      const { year, month } = clubBusinessDateParts(now);
      const first = new Date(Date.UTC(year, month - 1, 1, 7, 0, 0));
      const last = new Date(Date.UTC(year, month, 0, 7, 0, 0));
      return { from: startOfClubDay(first), to: endOfClubDay(last) };
    }
    case "year": {
      const { year } = clubBusinessDateParts(now);
      const first = new Date(Date.UTC(year, 0, 1, 7, 0, 0));
      const last = new Date(Date.UTC(year, 11, 31, 7, 0, 0));
      return { from: startOfClubDay(first), to: endOfClubDay(last) };
    }
    case "custom":
      return {
        from: from ? new Date(from) : startOfClubDay(now),
        to: to ? new Date(to) : endOfClubDay(now),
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
