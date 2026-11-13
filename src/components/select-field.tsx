"use client";

import { ChevronDown } from "lucide-react";
import type { SelectHTMLAttributes } from "react";
import { cn } from "@/lib/format";

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  wrapClassName?: string;
  /** Compact width for toolbar/language selectors */
  autoWidth?: boolean;
};

export function SelectField({ className, wrapClassName, autoWidth, children, ...props }: Props) {
  return (
    <div className={cn("select-wrap", autoWidth && "select-wrap-auto", wrapClassName)}>
      <select className={cn("input", className)} {...props}>
        {children}
      </select>
      <span className="select-chevron" aria-hidden>
        <ChevronDown size={16} strokeWidth={2.25} />
      </span>
    </div>
  );
}
