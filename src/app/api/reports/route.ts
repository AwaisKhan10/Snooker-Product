import { NextResponse } from "next/server";
import { requireAdmin, requireUser } from "@/lib/api";
import { getReport } from "@/server/club";
import type { DatePreset } from "@/lib/dates";

export async function GET(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const url = new URL(req.url);
  const preset = (url.searchParams.get("preset") || "today") as DatePreset;
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const report = await getReport(preset, from ? new Date(from) : undefined, to ? new Date(to) : undefined);
  return NextResponse.json(report);
}
