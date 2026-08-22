import { db } from "@/lib/db";
import {
  applyAdjustments,
  calculateBill,
  derivePaymentStatus,
  roundMoney,
  type BillingMethod,
} from "@/lib/billing";
import { rangeFromPreset, type DatePreset } from "@/lib/dates";
import { logActivity } from "@/lib/activity";
import type { AuthUser } from "@/lib/auth";

export async function getSettings() {
  const existing = await db.setting.findUnique({ where: { id: "club" } });
  if (existing) return existing;
  return db.setting.create({ data: { id: "club" } });
}

export function liveBill(
  startTime: Date,
  hourlyRate: number,
  method: BillingMethod,
  now = new Date(),
) {
  return calculateBill(startTime, now, hourlyRate, method);
}

export async function getDashboard() {
  const settings = await getSettings();
  const method = settings.billingMethod as BillingMethod;
  const { from, to } = rangeFromPreset("today");

  const [tables, todaySessions, expensesAgg, unpaid, recent] = await Promise.all([
    db.snookerTable.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        sessions: {
          where: { status: "ACTIVE" },
          include: { customer: true, sales: true },
          take: 1,
        },
      },
    }),
    db.session.findMany({
      where: { startTime: { gte: from, lte: to } },
      include: { customer: true, table: true, sales: true },
    }),
    db.expense.aggregate({
      where: { date: { gte: from, lte: to } },
      _sum: { amount: true },
    }),
    db.session.aggregate({
      where: { paymentStatus: { in: ["UNPAID", "PARTIAL"] }, status: "CLOSED" },
      _sum: { pendingAmount: true },
      _count: true,
    }),
    db.session.findMany({
      where: { status: "CLOSED" },
      orderBy: { endTime: "desc" },
      take: 8,
      include: { customer: true, table: true },
    }),
  ]);

  const now = new Date();
  const tableRows = tables.map((table) => {
    const active = table.sessions[0];
    if (!active) {
      return {
        id: table.id,
        name: table.name,
        status: table.status,
        customer: null,
        startTime: null,
        durationMs: 0,
        hourlyRate: table.hourlyRate,
        currentBill: 0,
        sessionId: null,
      };
    }
    const calc = liveBill(active.startTime, active.hourlyRate, method, now);
    const extras = active.sales.reduce((s, x) => s + x.total, 0);
    return {
      id: table.id,
      name: table.name,
      status: "PLAYING",
      customer: active.customer?.name ?? "Walk-in",
      startTime: active.startTime.toISOString(),
      durationMs: calc.durationMs,
      hourlyRate: active.hourlyRate,
      currentBill: calc.automaticAmount + extras,
      sessionId: active.id,
    };
  });

  const playing = tableRows.filter((t) => t.status === "PLAYING").length;
  const available = tables.filter((t) => t.status === "AVAILABLE").length;

  const closedToday = todaySessions.filter((s) => s.status === "CLOSED");
  const revenue = closedToday.reduce((s, x) => s + x.finalAmount, 0) +
    todaySessions
      .filter((s) => s.status === "ACTIVE")
      .reduce((s, x) => s + x.sales.reduce((a, p) => a + p.total, 0), 0);
  const expenses = expensesAgg._sum.amount ?? 0;
  const customerIds = new Set(todaySessions.map((s) => s.customerId).filter(Boolean));

  const week = rangeFromPreset("week");
  const weekClosed = await db.session.findMany({
    where: { status: "CLOSED", endTime: { gte: week.from, lte: week.to } },
  });

  const dailyMap = new Map<string, { revenue: number; customers: Set<string> }>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(week.from);
    d.setDate(week.from.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { revenue: 0, customers: new Set() });
  }
  for (const s of weekClosed) {
    const key = (s.endTime ?? s.startTime).toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    if (!row) continue;
    row.revenue += s.finalAmount;
    if (s.customerId) row.customers.add(s.customerId);
  }

  return {
    kpis: {
      totalTables: tables.length,
      available,
      playing,
      todaySessions: todaySessions.length,
      todayCustomers: customerIds.size,
      todayRevenue: revenue,
      todayExpenses: expenses,
      todayProfit: revenue - expenses,
      active: playing,
      unpaidCount: unpaid._count,
      unpaidAmount: unpaid._sum.pendingAmount ?? 0,
    },
    tables: tableRows,
    recent,
    charts: {
      revenue: [...dailyMap.entries()].map(([date, v]) => ({ date, value: v.revenue })),
      customers: [...dailyMap.entries()].map(([date, v]) => ({ date, value: v.customers.size })),
    },
    currency: settings.currency,
    billingMethod: settings.billingMethod,
    clubName: settings.clubName,
  };
}

export async function startSession(input: {
  tableId: string;
  customerId?: string | null;
  customerName?: string;
  customerPhone?: string;
  user: AuthUser;
}) {
  const table = await db.snookerTable.findUnique({ where: { id: input.tableId } });
  if (!table) throw new Error("Table not found");
  if (table.status === "PLAYING") throw new Error("Table is already in use");
  if (table.status === "MAINTENANCE") throw new Error("Table is under maintenance");

  let customerId = input.customerId ?? null;
  if (!customerId && input.customerName) {
    const created = await db.customer.create({
      data: { name: input.customerName, phone: input.customerPhone },
    });
    customerId = created.id;
  }

  const session = await db.session.create({
    data: {
      tableId: table.id,
      customerId,
      startTime: new Date(),
      hourlyRate: table.hourlyRate,
      status: "ACTIVE",
      paymentStatus: "UNPAID",
      createdById: input.user.id,
    },
  });

  await db.snookerTable.update({
    where: { id: table.id },
    data: { status: "PLAYING" },
  });

  await logActivity({
    userId: input.user.id,
    action: "START_SESSION",
    entity: "Session",
    entityId: session.id,
    details: `${input.user.name} started ${table.name}`,
  });

  return session;
}

export async function closeSession(input: {
  sessionId: string;
  discount?: number;
  manualAdjustment?: number;
  paidAmount?: number;
  adjustmentReason?: string;
  notes?: string;
  user: AuthUser;
}) {
  const session = await db.session.findUnique({
    where: { id: input.sessionId },
    include: { table: true, sales: true, customer: true },
  });
  if (!session || session.status !== "ACTIVE") throw new Error("Active session not found");

  const settings = await getSettings();
  const end = new Date();
  const calc = calculateBill(
    session.startTime,
    end,
    session.hourlyRate,
    settings.billingMethod as BillingMethod,
  );
  const extras = session.sales.reduce((s, x) => s + x.total, 0);
  const discount = roundMoney(input.discount ?? 0);
  const manualAdjustment = roundMoney(input.manualAdjustment ?? 0);
  const snookerFinal = applyAdjustments(calc.automaticAmount, discount, manualAdjustment);
  const finalAmount = snookerFinal + extras;
  const paidAmount = roundMoney(input.paidAmount ?? 0);
  const pendingAmount = roundMoney(Math.max(0, finalAmount - paidAmount));
  const paymentStatus = derivePaymentStatus(finalAmount, paidAmount, discount);

  const updated = await db.session.update({
    where: { id: session.id },
    data: {
      endTime: end,
      durationMs: Math.round(calc.durationMs),
      automaticAmount: calc.automaticAmount,
      discount,
      manualAdjustment,
      finalAmount,
      paidAmount,
      pendingAmount,
      paymentStatus,
      adjustmentReason: input.adjustmentReason,
      notes: input.notes,
      status: "CLOSED",
      closedById: input.user.id,
    },
    include: { table: true, customer: true, sales: { include: { product: true } } },
  });

  await db.snookerTable.update({
    where: { id: session.tableId },
    data: { status: "AVAILABLE" },
  });

  if (paidAmount > 0) {
    await db.payment.create({
      data: {
        sessionId: session.id,
        customerId: session.customerId,
        userId: input.user.id,
        amount: paidAmount,
        method: "CASH",
      },
    });
  }

  if (discount > 0 || manualAdjustment !== 0) {
    await logActivity({
      userId: input.user.id,
      action: "ADJUST_BILL",
      entity: "Session",
      entityId: session.id,
      details: `${input.user.name} changed bill from ${settings.currency}${calc.automaticAmount} → ${settings.currency}${snookerFinal}${input.adjustmentReason ? ` (${input.adjustmentReason})` : ""}`,
    });
  }

  await logActivity({
    userId: input.user.id,
    action: "CLOSE_SESSION",
    entity: "Session",
    entityId: session.id,
    details: `${input.user.name} closed ${session.table.name}`,
  });

  return updated;
}

export async function getReport(preset: DatePreset, from?: Date, to?: Date) {
  const range = rangeFromPreset(preset, from, to);
  const sessions = await db.session.findMany({
    where: { status: "CLOSED", endTime: { gte: range.from, lte: range.to } },
    include: { table: true, customer: true },
  });
  const expenses = await db.expense.findMany({
    where: { date: { gte: range.from, lte: range.to } },
  });
  const customers = await db.customer.findMany();

  const revenue = sessions.reduce((s, x) => s + x.finalAmount, 0);
  const discounts = sessions.reduce((s, x) => s + x.discount, 0);
  const pending = sessions.reduce((s, x) => s + x.pendingAmount, 0);
  const paid = sessions.reduce((s, x) => s + x.paidAmount, 0);
  const hours = sessions.reduce((s, x) => s + x.durationMs, 0) / 3_600_000;
  const expenseTotal = expenses.reduce((s, x) => s + x.amount, 0);
  const customerSet = new Set(sessions.map((s) => s.customerId).filter(Boolean));

  const tableStats = new Map<string, { name: string; sessions: number; hours: number; revenue: number }>();
  for (const s of sessions) {
    const cur = tableStats.get(s.tableId) ?? {
      name: s.table.name,
      sessions: 0,
      hours: 0,
      revenue: 0,
    };
    cur.sessions += 1;
    cur.hours += s.durationMs / 3_600_000;
    cur.revenue += s.finalAmount;
    tableStats.set(s.tableId, cur);
  }

  const dayMap = new Map<string, number>();
  for (const s of sessions) {
    const key = (s.endTime ?? s.startTime).toISOString().slice(0, 10);
    dayMap.set(key, (dayMap.get(key) ?? 0) + s.finalAmount);
  }

  const hourBuckets = [
    { label: "12 PM – 3 PM", key: "low", count: 0, band: "Low" },
    { label: "3 PM – 6 PM", key: "med", count: 0, band: "Medium" },
    { label: "6 PM – 9 PM", key: "high", count: 0, band: "High" },
    { label: "9 PM – 12 AM", key: "vhigh", count: 0, band: "Very High" },
  ];
  for (const s of sessions) {
    const h = s.startTime.getHours();
    if (h >= 12 && h < 15) hourBuckets[0].count++;
    else if (h >= 15 && h < 18) hourBuckets[1].count++;
    else if (h >= 18 && h < 21) hourBuckets[2].count++;
    else if (h >= 21 || h < 1) hourBuckets[3].count++;
  }

  const mostUsed = [...tableStats.values()].sort((a, b) => b.sessions - a.sessions)[0];
  const busiest = [...dayMap.entries()].sort((a, b) => b[1] - a[1])[0];

  const newCustomers = customers.filter(
    (c) => c.createdAt >= range.from && c.createdAt <= range.to,
  ).length;

  return {
    range,
    totals: {
      customers: customerSet.size,
      sessions: sessions.length,
      hours,
      revenue,
      discounts,
      pending,
      net: paid,
      expenses: expenseTotal,
      profit: revenue - expenseTotal,
      avgDurationMs:
        sessions.length === 0
          ? 0
          : sessions.reduce((s, x) => s + x.durationMs, 0) / sessions.length,
      mostUsedTable: mostUsed?.name ?? "—",
      busiestDay: busiest?.[0] ?? "—",
      newCustomers,
      returning: Math.max(0, customerSet.size - newCustomers),
    },
    daily: [...dayMap.entries()].map(([date, value]) => ({ date, value })),
    tables: [...tableStats.values()],
    peak: hourBuckets,
    sessions,
    expenses,
  };
}

export async function customerStats(customerId: string) {
  const sessions = await db.session.findMany({
    where: { customerId, status: "CLOSED" },
    orderBy: { startTime: "desc" },
  });
  return {
    totalSessions: sessions.length,
    totalMs: sessions.reduce((s, x) => s + x.durationMs, 0),
    totalSpent: sessions.reduce((s, x) => s + x.paidAmount, 0),
    pending: sessions.reduce((s, x) => s + x.pendingAmount, 0),
    lastVisit: sessions[0]?.endTime ?? sessions[0]?.startTime ?? null,
  };
}
