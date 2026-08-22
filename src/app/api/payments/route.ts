import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { derivePaymentStatus, roundMoney } from "@/lib/billing";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  const payments = await db.payment.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      customer: true,
      session: { include: { table: true } },
      user: { select: { name: true } },
    },
    take: 300,
  });
  const pending = await db.session.findMany({
    where: { paymentStatus: { in: ["UNPAID", "PARTIAL"] }, status: "CLOSED" },
    include: { customer: true, table: true },
    orderBy: { endTime: "desc" },
  });
  return NextResponse.json({ payments, pending });
}

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const body = await req.json();
  const session = await db.session.findUnique({ where: { id: body.sessionId } });
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });
  const amount = roundMoney(Number(body.amount));
  const paidAmount = session.paidAmount + amount;
  const pendingAmount = roundMoney(Math.max(0, session.finalAmount - paidAmount));
  const paymentStatus = derivePaymentStatus(session.finalAmount, paidAmount, session.discount);

  await db.payment.create({
    data: {
      sessionId: session.id,
      customerId: session.customerId,
      userId: user!.id,
      amount,
      method: body.method || "CASH",
      note: body.note,
    },
  });

  await db.session.update({
    where: { id: session.id },
    data: { paidAmount, pendingAmount, paymentStatus },
  });

  await logActivity({
    userId: user!.id,
    action: "PAYMENT",
    entity: "Payment",
    entityId: session.id,
    details: `${user!.name} received Rs.${amount} for session ${session.id}`,
  });

  return NextResponse.json({ ok: true });
}
