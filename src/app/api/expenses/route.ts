import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/api";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  const expenses = await db.expense.findMany({
    orderBy: { date: "desc" },
    include: { user: { select: { name: true } } },
    take: 300,
  });
  return NextResponse.json({ expenses });
}

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const body = await req.json();
  const expense = await db.expense.create({
    data: {
      category: body.category,
      amount: Number(body.amount),
      note: body.note || null,
      date: body.date ? new Date(body.date) : new Date(),
      userId: user!.id,
    },
  });
  await logActivity({
    userId: user!.id,
    action: "CREATE",
    entity: "Expense",
    entityId: expense.id,
    details: `${user!.name} added ${expense.category} expense Rs.${expense.amount}`,
  });
  return NextResponse.json({ expense });
}
