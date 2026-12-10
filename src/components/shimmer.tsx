"use client";

import { cn } from "@/lib/format";

export function Shimmer({ className }: { className?: string }) {
  return <div className={cn("shimmer-block", className)} aria-hidden />;
}

export function SoftRefreshBar({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="soft-refresh" role="status" aria-live="polite">
      <div className="soft-refresh__bar" />
    </div>
  );
}

type PageShimmerProps = {
  variant?: "floor" | "table" | "kpis" | "report" | "cards" | "form";
  className?: string;
};

/** Full-page professional skeleton while club data loads. */
export function PageShimmer({ variant = "table", className }: PageShimmerProps) {
  return (
    <div className={cn("page-shimmer", className)} role="status" aria-busy="true" aria-label="Loading">
      <div className="page-shimmer__head">
        <Shimmer className="h-8 w-48 rounded-lg" />
        <Shimmer className="h-10 w-28 rounded-xl" />
      </div>

      {(variant === "kpis" || variant === "report" || variant === "cards") && (
        <div className="page-shimmer__kpis">
          {Array.from({ length: variant === "report" ? 8 : 4 }).map((_, i) => (
            <div key={i} className="page-shimmer__kpi">
              <Shimmer className="h-3 w-20 rounded" />
              <Shimmer className="mt-3 h-7 w-24 rounded-md" />
            </div>
          ))}
        </div>
      )}

      {variant === "floor" && (
        <div className="page-shimmer__floor">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="page-shimmer__table-card">
              <Shimmer className="h-5 w-24 rounded" />
              <Shimmer className="mx-auto mt-6 h-28 w-28 rounded-full" />
              <Shimmer className="mt-6 h-4 w-32 rounded" />
              <div className="mt-4 flex gap-2">
                <Shimmer className="h-10 flex-1 rounded-xl" />
                <Shimmer className="h-10 flex-1 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      )}

      {variant === "cards" && (
        <div className="page-shimmer__cards">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="page-shimmer__card">
              <Shimmer className="h-4 w-28 rounded" />
              <Shimmer className="mt-3 h-6 w-20 rounded" />
              <Shimmer className="mt-4 h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
      )}

      {(variant === "table" || variant === "report") && (
        <div className="page-shimmer__panel">
          <div className="page-shimmer__toolbar">
            <Shimmer className="h-10 w-full max-w-xs rounded-xl" />
            <Shimmer className="h-10 w-28 rounded-xl" />
          </div>
          <div className="page-shimmer__rows">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="page-shimmer__row">
                <Shimmer className="h-4 w-[18%] rounded" />
                <Shimmer className="h-4 w-[14%] rounded" />
                <Shimmer className="h-4 w-[12%] rounded" />
                <Shimmer className="h-4 w-[12%] rounded" />
                <Shimmer className="h-4 w-[16%] rounded hidden sm:block" />
                <Shimmer className="h-8 w-24 rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      )}

      {variant === "form" && (
        <div className="page-shimmer__panel max-w-xl">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="mb-4">
              <Shimmer className="mb-2 h-3 w-24 rounded" />
              <Shimmer className="h-11 w-full rounded-xl" />
            </div>
          ))}
          <Shimmer className="mt-2 h-11 w-32 rounded-xl" />
        </div>
      )}

      {variant === "report" && (
        <div className="page-shimmer__chart mt-4">
          <Shimmer className="h-48 w-full rounded-2xl" />
        </div>
      )}
    </div>
  );
}
