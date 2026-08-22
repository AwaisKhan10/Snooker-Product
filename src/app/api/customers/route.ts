import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { customerStats } from "@/server/club";

export async function GET(req: Request) {
  const { error } = await requireUser();
  if (error) return error;
  const q = new URL(req.url).searchParams.get("q") || "";
  const customers = await db.customer.findMany({
    where: q
      ? { OR: [{ name: { contains: q } }, { phone: { contains: q } }] }
      : undefined,
    orderBy: { name: "asc" },
  });
  const withStats = await Promise.all(
    customers.map(async (c) => ({ ...c, stats: await customerStats(c.id) })),
  );
  return NextResponse.json({ customers: withStats });
}

export async function POST(req: Request) {
  const { error } = await requireUser();
  if (error) return error;
  const body = await req.json();
  const customer = await db.customer.create({
    data: {
      name: body.name,
      phone: body.phone || null,
      notes: body.notes || null,
    },
  });
  return NextResponse.json({ customer });
}
