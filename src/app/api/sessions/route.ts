import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { startSession, closeSession, getSettings, liveBill } from "@/server/club";
import type { BillingMethod } from "@/lib/billing";

export async function GET(req: Request) {
  const { error } = await requireUser();
  if (error) return error;
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const payment = url.searchParams.get("payment");
  const tableId = url.searchParams.get("tableId");
  const customerId = url.searchParams.get("customerId");
  const q = url.searchParams.get("q");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const sessions = await db.session.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(payment ? { paymentStatus: payment } : {}),
      ...(tableId ? { tableId } : {}),
      ...(customerId ? { customerId } : {}),
      ...(from || to
        ? {
            startTime: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { customer: { name: { contains: q } } },
              { table: { name: { contains: q } } },
            ],
          }
        : {}),
    },
    include: { customer: true, table: true, sales: { include: { product: true } } },
    orderBy: { startTime: "desc" },
    take: 400,
  });

  const settings = await getSettings();
  const method = settings.billingMethod as BillingMethod;
  const now = new Date();
  const mapped = sessions.map((s) => {
    if (s.status !== "ACTIVE") return s;
    const calc = liveBill(s.startTime, s.hourlyRate, method, now);
    const extras = s.sales.reduce((a, p) => a + p.total, 0);
    return {
      ...s,
      durationMs: calc.durationMs,
      automaticAmount: calc.automaticAmount,
      finalAmount: calc.automaticAmount + extras,
    };
  });

  return NextResponse.json({ sessions: mapped, currency: settings.currency });
}

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const body = await req.json();
  if (body.action === "start") {
    const session = await startSession({
      tableId: body.tableId,
      customerId: body.customerId,
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      user: user!,
    });
    return NextResponse.json({ session });
  }
  if (body.action === "close") {
    const session = await closeSession({
      sessionId: body.sessionId,
      discount: Number(body.discount || 0),
      manualAdjustment: Number(body.manualAdjustment || 0),
      paidAmount: Number(body.paidAmount || 0),
      adjustmentReason: body.adjustmentReason,
      notes: body.notes,
      user: user!,
    });
    return NextResponse.json({ session });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
