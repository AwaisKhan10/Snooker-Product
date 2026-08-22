import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/api";

export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const logs = await db.activityLog.findMany({
    orderBy: { createdAt: "desc" },
    include: { user: { select: { name: true } } },
    take: 200,
  });
  return NextResponse.json({ logs });
}
