import { NextResponse } from "next/server";
import { requireAdmin, requireUser } from "@/lib/api";
import { getReport } from "@/server/club";
import type { DatePreset } from "@/lib/dates";

function csvEscape(v: unknown) {
  const s = String(v ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const url = new URL(req.url);
  const preset = (url.searchParams.get("preset") || "month") as DatePreset;
  const format = url.searchParams.get("format") || "csv";
  const report = await getReport(preset);

  const header = [
    "Date",
    "Table",
    "Customer",
    "Start",
    "End",
    "DurationMs",
    "AutoBill",
    "Discount",
    "FinalBill",
    "Paid",
    "Pending",
    "Payment",
  ];
  const rows = report.sessions.map((s) => [
    (s.endTime ?? s.startTime).toISOString().slice(0, 10),
    s.table.name,
    s.customer?.name ?? "Walk-in",
    s.startTime.toISOString(),
    s.endTime?.toISOString() ?? "",
    s.durationMs,
    s.automaticAmount,
    s.discount,
    s.finalAmount,
    s.paidAmount,
    s.pendingAmount,
    s.paymentStatus,
  ]);

  if (format === "json") {
    return NextResponse.json({ report });
  }

  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="snooker-report-${preset}.csv"`,
    },
  });
}
