import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/api";
import { logActivity } from "@/lib/activity";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const { id } = await ctx.params;
  const body = await req.json();
  const prev = await db.snookerTable.findUnique({ where: { id } });
  if (!prev) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const table = await db.snookerTable.update({
    where: { id },
    data: {
      name: body.name ?? prev.name,
      type: body.type ?? prev.type,
      hourlyRate: body.hourlyRate != null ? Number(body.hourlyRate) : prev.hourlyRate,
      status: body.status ?? prev.status,
      notes: body.notes ?? prev.notes,
    },
  });
  if (prev.hourlyRate !== table.hourlyRate) {
    await logActivity({
      userId: user!.id,
      action: "UPDATE",
      entity: "SnookerTable",
      entityId: table.id,
      details: `${user!.name} changed ${table.name} rate from Rs.${prev.hourlyRate} → Rs.${table.hourlyRate}`,
    });
  }
  return NextResponse.json({ table });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const { id } = await ctx.params;
  const table = await db.snookerTable.findUnique({ where: { id } });
  if (!table) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sessionCount = await db.session.count({ where: { tableId: id } });
  if (sessionCount > 0) {
    return NextResponse.json(
      {
        error:
          "This table has session history and cannot be deleted. Set it to Maintenance to hide it from play.",
      },
      { status: 409 },
    );
  }
  await db.snookerTable.delete({ where: { id } });
  await logActivity({
    userId: user!.id,
    action: "DELETE",
    entity: "SnookerTable",
    entityId: id,
    details: `${user!.name} deleted ${table.name}`,
  });
  return NextResponse.json({ ok: true });
}
