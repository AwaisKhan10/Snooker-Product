import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/api";

export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;

  const [users, customers, tables, sessions, payments, expenses, products, sales, settings, logs] =
    await Promise.all([
      db.user.findMany({ select: { id: true, name: true, email: true, role: true, active: true, createdAt: true } }),
      db.customer.findMany(),
      db.snookerTable.findMany(),
      db.session.findMany(),
      db.payment.findMany(),
      db.expense.findMany(),
      db.product.findMany(),
      db.productSale.findMany(),
      db.setting.findMany(),
      db.activityLog.findMany({ take: 500, orderBy: { createdAt: "desc" } }),
    ]);

  return NextResponse.json({
    exportedAt: new Date().toISOString(),
    users,
    customers,
    tables,
    sessions,
    payments,
    expenses,
    products,
    sales,
    settings,
    logs,
  });
}
