import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/api";
import { logActivity } from "@/lib/activity";
import { getSettings } from "@/server/club";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  const tables = await db.snookerTable.findMany({ orderBy: { sortOrder: "asc" } });
  return NextResponse.json({ tables });
}

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const body = await req.json();
  const settings = await getSettings();
  const table = await db.snookerTable.create({
    data: {
      name: body.name,
      type: body.type || "Standard",
      hourlyRate: Number(body.hourlyRate ?? settings.defaultHourlyRate),
      status: body.status || "AVAILABLE",
      notes: body.notes || null,
      sortOrder: Number(body.sortOrder ?? 99),
    },
  });
  await logActivity({
    userId: user!.id,
    action: "CREATE",
    entity: "SnookerTable",
    entityId: table.id,
    details: `${user!.name} created ${table.name} at ${settings.currency}${table.hourlyRate}/hr`,
  });
  return NextResponse.json({ table });
}
