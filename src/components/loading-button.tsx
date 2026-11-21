"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/format";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
};

export function LoadingButton({
  loading = false,
  className,
  disabled,
  children,
  type = "button",
  ...props
}: Props) {
  return (
    <button
      type={type}
      className={cn("btn", loading && "btn-loading", className)}
      disabled={disabled || loading}
      aria-busy={loading}
      {...props}
    >
      {loading ? <span className="btn-spinner" aria-hidden /> : null}
      <span>{children}</span>
    </button>
  );
}
