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
} from "date-fns";

export type DatePreset = "today" | "yesterday" | "week" | "month" | "year" | "custom";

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
        from: from ? startOfDay(from) : startOfDay(now),
        to: to ? endOfDay(to) : endOfDay(now),
      };
  }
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
