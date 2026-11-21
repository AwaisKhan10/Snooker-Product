"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  value: number;
  onChange: (value: number) => void;
  /** Value used when the field is cleared / invalid on blur. Default 0. */
  emptyValue?: number;
};

/**
 * Number input that allows clearing "0" while typing.
 * Keeps an empty string locally on focus; commits a number on blur.
 */
export function NumberField({
  value,
  onChange,
  emptyValue = 0,
  min,
  max,
  step,
  className = "input",
  onFocus,
  onBlur,
  ...rest
}: Props) {
  const focused = useRef(false);
  const [text, setText] = useState(() => formatNum(value));

  useEffect(() => {
    if (!focused.current) setText(formatNum(value));
  }, [value]);

  function commit(raw: string) {
    const parsed = parseLoose(raw);
    let next = parsed == null ? emptyValue : parsed;
    if (min != null && Number.isFinite(Number(min))) next = Math.max(Number(min), next);
    if (max != null && Number.isFinite(Number(max))) next = Math.min(Number(max), next);
    onChange(next);
    setText(formatNum(next));
  }

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      className={className}
      value={text}
      min={min}
      max={max}
      step={step}
      onFocus={(e) => {
        focused.current = true;
        onFocus?.(e);
      }}
      onBlur={(e) => {
        focused.current = false;
        commit(e.target.value);
        onBlur?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (!isAllowed(raw)) return;
        setText(raw);
        const parsed = parseLoose(raw);
        if (parsed == null) {
          onChange(emptyValue);
          return;
        }
        let next = parsed;
        if (min != null && Number.isFinite(Number(min))) next = Math.max(Number(min), next);
        if (max != null && Number.isFinite(Number(max))) next = Math.min(Number(max), next);
        onChange(next);
      }}
    />
  );
}

function formatNum(n: number) {
  if (!Number.isFinite(n)) return "";
  return String(n);
}

function isAllowed(raw: string) {
  return raw === "" || raw === "-" || raw === "." || /^-?\d*\.?\d*$/.test(raw);
}

function parseLoose(raw: string): number | null {
  const t = raw.trim();
  if (t === "" || t === "-" || t === "." || t === "-.") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
