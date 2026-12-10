"use client";

import type { ReactNode } from "react";

export type SnookerTableTone = "green" | "blue" | "amber" | "teal" | "purple" | "black" | "slate";

type Props = {
  number: number | string;
  name: string;
  tone: SnookerTableTone;
  status: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
};

export function SnookerTableCard({
  number,
  name,
  tone,
  status,
  footer,
  children,
}: Props) {
  return (
    <article className={`snooker-table snooker-table--${tone}`}>
      <div className="snooker-table__rail" aria-hidden>
        <span className="snooker-table__pocket snooker-table__pocket--tl" />
        <span className="snooker-table__pocket snooker-table__pocket--tr" />
        <span className="snooker-table__pocket snooker-table__pocket--ml" />
        <span className="snooker-table__pocket snooker-table__pocket--mr" />
        <span className="snooker-table__pocket snooker-table__pocket--bl" />
        <span className="snooker-table__pocket snooker-table__pocket--br" />
      </div>
      <div className="snooker-table__felt">
        <div className="snooker-table__markings" aria-hidden />
        <div className="snooker-table__num">{number}</div>
        <div className="snooker-table__body">
          {children ?? <div className="snooker-table__label">{name}</div>}
        </div>
        <div className="snooker-table__status">{status}</div>
        {footer ? <div className="snooker-table__footer">{footer}</div> : null}
      </div>
    </article>
  );
}
