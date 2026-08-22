import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { requireAdmin, requireUser } from "@/lib/api";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const users = await db.user.findMany({
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ users });
}

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const body = await req.json();
  const created = await db.user.create({
    data: {
      name: body.name,
      email: String(body.email).toLowerCase().trim(),
      passwordHash: await hashPassword(body.password || "staff123"),
      role: body.role === "ADMIN" ? "ADMIN" : "STAFF",
    },
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  await logActivity({
    userId: user!.id,
    action: "CREATE",
    entity: "User",
    entityId: created.id,
    details: `${user!.name} created staff ${created.name} (${created.role})`,
  });
  return NextResponse.json({ user: created });
}
