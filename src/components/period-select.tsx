"use client";

import { SelectField } from "@/components/select-field";
import { useI18n } from "@/i18n/provider";
import type { DatePreset } from "@/lib/dates";

const DEFAULT_OPTIONS: DatePreset[] = ["today", "yesterday", "week", "month", "year"];

export function PeriodSelect({
  value,
  onChange,
  options = DEFAULT_OPTIONS,
  className = "!w-44",
}: {
  value: string;
  onChange: (value: DatePreset) => void;
  options?: DatePreset[];
  className?: string;
}) {
  const { t } = useI18n();
  const labels: Partial<Record<DatePreset, string>> = {
    today: t.reports.today,
    yesterday: t.reports.yesterday,
    week: t.reports.thisWeek,
    month: t.reports.thisMonth,
    year: t.reports.thisYear,
    custom: t.reports.custom,
  };

  return (
    <SelectField
      autoWidth
      className={className}
      value={value}
      aria-label={t.common.filter}
      onChange={(e) => onChange(e.target.value as DatePreset)}
    >
      {options.map((opt) => (
        <option key={opt} value={opt}>{labels[opt] ?? opt}</option>
      ))}
    </SelectField>
  );
}
