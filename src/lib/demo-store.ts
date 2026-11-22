import {
  applyAdjustments,
  calculateBill,
  derivePaymentStatus,
  roundMoney,
  type BillingMethod,
} from "@/lib/billing";
import { rangeFromPreset, type DatePreset } from "@/lib/dates";
import { normalizePaymentMethod } from "@/lib/payments";

export const DEMO_COOKIE = "sc_demo";
export const DEMO_USER_KEY = "sc_demo_user";
const STORE_KEY = "sc_demo_db";

export type DemoUser = { id: string; name: string; email: string; role: "ADMIN" | "STAFF" };

type Customer = { id: string; name: string; phone: string | null; notes: string | null; createdAt: string };
type Table = {
  id: string;
  name: string;
  type: string;
  hourlyRate: number;
  status: string;
  notes: string | null;
  sortOrder: number;
};
type Product = {
  id: string;
  name: string;
  price: number;
  costPrice: number;
  category: string;
  stock: number;
};
type Sale = {
  id: string;
  productId: string;
  sessionId: string | null;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  total: number;
  product: { name: string };
};
type DebtBucket = "NONE" | "PENDING" | "QARZA";

type Session = {
  id: string;
  customerId: string | null;
  tableId: string;
  startTime: string;
  endTime: string | null;
  durationMs: number;
  hourlyRate: number;
  automaticAmount: number;
  discount: number;
  discountReason: string | null;
  manualAdjustment: number;
  finalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paymentStatus: string;
  /** Unpaid remainder: PENDING (daily) until owner moves to QARZA */
  debtBucket: DebtBucket;
  status: string; // ACTIVE | PAUSED | CLOSED
  pausedAt: string | null;
  pausedMs: number;
  notes: string | null;
};

function resolveDebtBucket(pendingAmount: number, requested?: unknown): DebtBucket {
  if (pendingAmount <= 0) return "NONE";
  const raw = String(requested ?? "PENDING").toUpperCase();
  return raw === "QARZA" ? "QARZA" : "PENDING";
}

/** Close / pending needs a real name or phone so debt can be tracked. */
function resolveCloseContact(
  body: { customerName?: unknown; customerPhone?: unknown; customerId?: unknown },
  customerId?: string | null,
) {
  const id = customerId ?? (body.customerId ? String(body.customerId) : null);
  const existing = id ? customerById(id) : null;
  const rawName = String(body.customerName ?? "").trim();
  const rawPhone = String(body.customerPhone ?? "").trim();
  const existingName =
    existing?.name && existing.name !== "Walk-in" ? existing.name : "";
  const name = rawName && rawName !== "Walk-in" ? rawName : existingName;
  const phone = rawPhone || existing?.phone || "";
  return { name, phone };
}

function hasCustomerContact(name: string, phone: string) {
  return Boolean(name.trim() || phone.trim());
}

function isOutstanding(s: Session) {
  return (
    s.status === "CLOSED" &&
    s.pendingAmount > 0 &&
    (s.paymentStatus === "UNPAID" || s.paymentStatus === "PARTIAL")
  );
}

function debtBucketOf(s: Session): DebtBucket {
  if (!isOutstanding(s)) return "NONE";
  return s.debtBucket === "QARZA" ? "QARZA" : "PENDING";
}

function isOpenSession(s: Session) {
  return s.status === "ACTIVE" || s.status === "PAUSED";
}

function sessionPause(s: Session) {
  return {
    pausedMs: s.pausedMs || 0,
    pausedAt: s.pausedAt ? new Date(s.pausedAt) : null,
  };
}
type Payment = {
  id: string;
  sessionId: string | null;
  customerId: string | null;
  userId: string;
  amount: number;
  method: string;
  createdAt: string;
};
type Expense = { id: string; category: string; amount: number; note: string | null; date: string; userId: string };
type Staff = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  createdAt: string;
  password?: string;
};
type Log = { id: string; userId: string | null; details: string; createdAt: string };
type DeletedKind = "BILL" | "PAYMENT_UNDO" | "PAYMENT_EDIT" | "EXPENSE" | "TABLE";
type DeletedRecord = {
  id: string;
  kind: DeletedKind;
  title: string;
  summary: string;
  amount: number;
  deletedAt: string;
  deletedByUserId: string | null;
  restoredAt: string | null;
  payload: Record<string, unknown>;
};
type Settings = {
  clubName: string;
  address: string;
  phone: string;
  currency: string;
  defaultHourlyRate: number;
  taxPercent: number;
  billingMethod: BillingMethod;
  receiptFooter: string;
};

type Store = {
  settings: Settings;
  users: Staff[];
  customers: Customer[];
  tables: Table[];
  products: Product[];
  sessions: Session[];
  sales: Sale[];
  payments: Payment[];
  expenses: Expense[];
  logs: Log[];
  deletedHistory: DeletedRecord[];
};

function nid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function iso(d: Date) {
  return d.toISOString();
}

const USERS: DemoUser[] = [
  { id: "usr-owner", name: "Club Owner", email: "zari@gmail.com", role: "ADMIN" },
];

/** Empty club — only the owner account + 4 available tables. */
function seed(): Store {
  const now = iso(new Date());
  return {
    settings: {
      clubName: "Peshawar Snooker Lounge",
      address: "Peshawar",
      phone: "",
      currency: "Rs.",
      defaultHourlyRate: 500,
      taxPercent: 0,
      billingMethod: "PER_MINUTE",
      receiptFooter: "Thank you for playing. Come again!",
    },
    users: [
      {
        id: "usr-owner",
        name: "Club Owner",
        email: "zari@gmail.com",
        role: "ADMIN",
        active: true,
        password: "Owner@1234",
        createdAt: now,
      },
    ],
    customers: [],
    tables: [1, 2, 3, 4].map((n) => ({
      id: `tbl-${n}`,
      name: `Table ${n}`,
      type: "Standard",
      hourlyRate: 500,
      status: "AVAILABLE",
      notes: null,
      sortOrder: n,
    })),
    products: [],
    sessions: [],
    sales: [],
    payments: [],
    expenses: [],
    logs: [],
    deletedHistory: [],
  };
}

let memory: Store | null = null;
let requestUser: DemoUser | null = null;

function normalizeStore(store: Store): Store {
  if (!Array.isArray(store.deletedHistory)) store.deletedHistory = [];
  for (const s of store.sessions) {
    if (typeof s.pausedMs !== "number") s.pausedMs = 0;
    if (s.pausedAt === undefined) s.pausedAt = null;
    if (!s.debtBucket) {
      s.debtBucket = isOutstanding(s) ? "PENDING" : "NONE";
    } else if (s.pendingAmount <= 0) {
      s.debtBucket = "NONE";
    }
    if (s.discountReason === undefined) s.discountReason = null;
  }
  for (const p of store.products) {
    if (typeof p.costPrice !== "number" || Number.isNaN(p.costPrice)) p.costPrice = 0;
  }
  for (const sale of store.sales) {
    if (typeof sale.unitCost !== "number" || Number.isNaN(sale.unitCost)) {
      const product = store.products.find((p) => p.id === sale.productId);
      sale.unitCost = product?.costPrice ?? 0;
    }
  }
  for (const table of store.tables) {
    const open = store.sessions.some((s) => s.tableId === table.id && (s.status === "ACTIVE" || s.status === "PAUSED"));
    if (open) {
      table.status = "PLAYING";
    } else if (table.status === "PLAYING") {
      // Keep MAINTENANCE / RETIRED; only clear stale PLAYING
      table.status = "AVAILABLE";
    }
  }
  return store;
}

function productSummary(store: Store) {
  const stockUnits = store.products.reduce((s, p) => s + Math.max(0, p.stock), 0);
  const stockCostValue = store.products.reduce((s, p) => s + Math.max(0, p.stock) * (p.costPrice || 0), 0);
  const stockSaleValue = store.products.reduce((s, p) => s + Math.max(0, p.stock) * p.price, 0);
  const soldUnits = store.sales.reduce((s, x) => s + x.quantity, 0);
  const soldRevenue = store.sales.reduce((s, x) => s + x.total, 0);
  const soldCost = store.sales.reduce((s, x) => s + x.quantity * (x.unitCost || 0), 0);
  return {
    stockUnits,
    stockCostValue: roundMoney(stockCostValue),
    stockSaleValue: roundMoney(stockSaleValue),
    soldUnits,
    soldRevenue: roundMoney(soldRevenue),
    soldCost: roundMoney(soldCost),
    profit: roundMoney(soldRevenue - soldCost),
  };
}

/** Split collected money on a closed session into snooker vs product. */
function sessionRevenueSplit(session: Session) {
  const extras = sessionSales(session.id).reduce((s, x) => s + x.total, 0);
  const snookerBill = Math.max(0, roundMoney(session.finalAmount - extras));
  const paid = Math.max(0, session.paidAmount);
  const snookerCollected = Math.min(paid, snookerBill);
  const productCollected = Math.max(0, roundMoney(paid - snookerCollected));
  return { snookerBill, extras, snookerCollected, productCollected };
}

/** Server/Firestore: inject store for this request. Pass null to force a fresh seed. */
export function hydrateDemoStore(store: Store | null) {
  memory = store ? normalizeStore(structuredClone(store)) : seed();
  // Keep a browser copy so floor ops can continue when Wi‑Fi drops
  if (typeof window !== "undefined") persist();
}

/** True when a local club database is already cached in this browser. */
export function hasLocalClubCache(): boolean {
  if (typeof window === "undefined") return false;
  if (memory) return true;
  try {
    return Boolean(localStorage.getItem(STORE_KEY));
  } catch {
    return false;
  }
}

export function snapshotDemoStore(): Store {
  return structuredClone(load());
}

export function setDemoRequestUser(user: DemoUser | null) {
  requestUser = user;
}

function load(): Store {
  if (memory) return memory;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Store;
        // Keep club at 4 tables — refresh demo data if older seeds had more.
        if (Array.isArray(parsed.tables) && parsed.tables.length === 4) {
          memory = normalizeStore(parsed);
          persist();
          return memory;
        }
      }
    } catch {
      /* use seed */
    }
  }
  memory = seed();
  persist();
  return memory;
}

function persist() {
  if (!memory) return;
  if (typeof window !== "undefined") {
    localStorage.setItem(STORE_KEY, JSON.stringify(memory));
  }
}

function userById(id: string | null | undefined) {
  return load().users.find((u) => u.id === id) ?? null;
}

function customerById(id: string | null) {
  return id ? load().customers.find((c) => c.id === id) ?? null : null;
}

function tableById(id: string) {
  return load().tables.find((t) => t.id === id) ?? null;
}

function sessionSales(sessionId: string) {
  return load().sales.filter((s) => s.sessionId === sessionId);
}

function currentUser(): DemoUser {
  if (requestUser) return requestUser;
  return readDemoUser() ?? USERS[0];
}

function log(details: string) {
  const store = load();
  const user = currentUser();
  store.logs.unshift({
    id: nid("log"),
    userId: user.id,
    details,
    createdAt: iso(new Date()),
  });
}

function pushDeleted(record: Omit<DeletedRecord, "id" | "deletedAt" | "restoredAt" | "deletedByUserId"> & {
  deletedByUserId?: string | null;
}) {
  const store = load();
  const user = currentUser();
  store.deletedHistory.unshift({
    id: nid("del"),
    deletedAt: iso(new Date()),
    restoredAt: null,
    deletedByUserId: record.deletedByUserId ?? user.id,
    kind: record.kind,
    title: record.title,
    summary: record.summary,
    amount: record.amount,
    payload: structuredClone(record.payload),
  });
  if (store.deletedHistory.length > 400) {
    store.deletedHistory = store.deletedHistory.slice(0, 400);
  }
}

function archiveBillDeletion(sessionId: string, reason: string) {
  const store = load();
  const session = store.sessions.find((s) => s.id === sessionId);
  if (!session) return;
  const payments = store.payments.filter((p) => p.sessionId === sessionId);
  const sales = sessionSales(sessionId);
  const customer = customerById(session.customerId);
  const table = tableById(session.tableId);
  pushDeleted({
    kind: "BILL",
    title: `${customer?.name ?? "Walk-in"} · ${table?.name ?? "Table"}`,
    summary: reason,
    amount: session.paidAmount || session.finalAmount || 0,
    payload: {
      session: structuredClone(session),
      payments: structuredClone(payments),
      sales: structuredClone(sales),
      customer: customer ? structuredClone(customer) : null,
    },
  });
}

function tableOrRemoved(tableId: string): Table {
  return (
    tableById(tableId) ?? {
      id: tableId,
      name: "Removed table",
      type: "Standard",
      hourlyRate: 0,
      status: "RETIRED",
      notes: null,
      sortOrder: 999,
    }
  );
}

function decorateSession(s: Session) {
  const settings = load().settings;
  const sales = sessionSales(s.id);
  if (!isOpenSession(s)) {
    return {
      ...s,
      customer: customerById(s.customerId),
      table: tableOrRemoved(s.tableId),
      sales,
    };
  }
  const pause = sessionPause(s);
  const calc = calculateBill(
    new Date(s.startTime),
    new Date(),
    s.hourlyRate,
    settings.billingMethod,
    pause.pausedMs,
    pause.pausedAt,
  );
  const extras = sales.reduce((a, p) => a + p.total, 0);
  return {
    ...s,
    durationMs: calc.durationMs,
    automaticAmount: calc.automaticAmount,
    finalAmount: calc.automaticAmount + extras,
    customer: customerById(s.customerId),
    table: tableOrRemoved(s.tableId),
    sales,
  };
}

function dashboard(preset: DatePreset = "today") {
  const store = load();
  const method = store.settings.billingMethod;
  const safePreset: DatePreset = ["today", "yesterday", "week", "month", "year"].includes(preset)
    ? preset
    : "today";
  const { from, to } = rangeFromPreset(safePreset);
  const now = new Date();
  const tables = [...store.tables].sort((a, b) => a.sortOrder - b.sortOrder);
  const tableRows = tables.map((table) => {
    const active = store.sessions.find((s) => s.tableId === table.id && isOpenSession(s));
    if (!active) {
      if (table.status === "PLAYING") table.status = "AVAILABLE";
      return {
        id: table.id,
        name: table.name,
        status: table.status === "MAINTENANCE" ? "MAINTENANCE" : "AVAILABLE",
        customer: null,
        startTime: null,
        durationMs: 0,
        hourlyRate: table.hourlyRate,
        currentBill: 0,
        sessionId: null,
        sessionStatus: null as string | null,
        pausedAt: null as string | null,
        pausedMs: 0,
        extrasTotal: 0,
      };
    }
    const pause = sessionPause(active);
    const calc = calculateBill(
      new Date(active.startTime),
      now,
      active.hourlyRate,
      method,
      pause.pausedMs,
      pause.pausedAt,
    );
    const extras = sessionSales(active.id).reduce((s, x) => s + x.total, 0);
    return {
      id: table.id,
      name: table.name,
      status: "PLAYING",
      customer: customerById(active.customerId)?.name ?? "Walk-in",
      startTime: active.startTime,
      durationMs: calc.durationMs,
      hourlyRate: active.hourlyRate,
      extrasTotal: extras,
      currentBill: calc.automaticAmount + extras,
      sessionId: active.id,
      sessionStatus: active.status,
      pausedAt: active.pausedAt,
      pausedMs: active.pausedMs || 0,
    };
  });

  const todaySessions = store.sessions.filter((s) => {
    const t = new Date(s.startTime);
    return t >= from && t <= to;
  });
  // Revenue = money actually collected (payments). Deleted payments drop out immediately.
  const revenue = store.payments
    .filter((p) => {
      const d = new Date(p.createdAt);
      return d >= from && d <= to;
    })
    .reduce((s, p) => s + p.amount, 0);
  const closedInRange = store.sessions.filter((s) => {
    if (s.status !== "CLOSED") return false;
    const t = new Date(s.endTime ?? s.startTime);
    return t >= from && t <= to;
  });
  let snookerRevenue = 0;
  let productRevenue = 0;
  for (const s of closedInRange) {
    const split = sessionRevenueSplit(s);
    snookerRevenue += split.snookerCollected;
    productRevenue += split.productCollected;
  }
  snookerRevenue = roundMoney(snookerRevenue);
  productRevenue = roundMoney(productRevenue);
  const expenses = store.expenses
    .filter((e) => {
      const d = new Date(e.date);
      return d >= from && d <= to;
    })
    .reduce((s, e) => s + e.amount, 0);
  const unpaid = store.sessions.filter((s) => isOutstanding(s));
  const pendingDebts = unpaid.filter((s) => debtBucketOf(s) === "PENDING");
  const qarzaDebts = unpaid.filter((s) => debtBucketOf(s) === "QARZA");
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayPending = pendingDebts.filter((s) => {
    const t = new Date(s.endTime ?? s.startTime);
    return t >= todayStart;
  });
  const dailyMap = new Map<string, { revenue: number; customers: Set<string> }>();
  const dayMs = 86_400_000;
  const days = Math.max(1, Math.min(62, Math.ceil((to.getTime() - from.getTime()) / dayMs) + 1));
  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setDate(from.getDate() + i);
    if (d > to) break;
    dailyMap.set(d.toISOString().slice(0, 10), { revenue: 0, customers: new Set() });
  }
  for (const p of store.payments) {
    const key = new Date(p.createdAt).toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    if (!row) continue;
    row.revenue += p.amount;
  }
  for (const s of todaySessions) {
    const key = new Date(s.startTime).toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    if (!row || !s.customerId) continue;
    row.customers.add(s.customerId);
  }
  const recent = store.sessions
    .filter((s) => s.status === "CLOSED")
    .sort((a, b) => +new Date(b.endTime ?? b.startTime) - +new Date(a.endTime ?? a.startTime))
    .slice(0, 8)
    .map((s) => ({
      ...s,
      customer: customerById(s.customerId),
      table: tableById(s.tableId)!,
    }));

  const mapDebt = (s: Session) => ({
    id: s.id,
    pendingAmount: s.pendingAmount,
    finalAmount: s.finalAmount,
    paidAmount: s.paidAmount,
    paymentStatus: s.paymentStatus,
    debtBucket: debtBucketOf(s),
    endTime: s.endTime,
    customer: customerById(s.customerId),
    table: tableById(s.tableId),
  });

  const debts = todayPending
    .slice()
    .sort((a, b) => b.pendingAmount - a.pendingAmount)
    .slice(0, 12)
    .map(mapDebt);

  const qarzaList = qarzaDebts
    .slice()
    .sort((a, b) => b.pendingAmount - a.pendingAmount)
    .slice(0, 12)
    .map(mapDebt);

  return {
    kpis: {
      totalTables: tables.length,
      available: tables.filter((t) => t.status === "AVAILABLE").length,
      maintenance: tables.filter((t) => t.status === "MAINTENANCE").length,
      playing: tableRows.filter((t) => t.status === "PLAYING").length,
      todaySessions: todaySessions.length,
      todayCustomers: new Set(todaySessions.map((s) => s.customerId).filter(Boolean)).size,
      todayRevenue: revenue,
      snookerRevenue,
      productRevenue,
      todayExpenses: expenses,
      todayProfit: revenue - expenses,
      active: tableRows.filter((t) => t.status === "PLAYING").length,
      unpaidCount: pendingDebts.length,
      unpaidAmount: pendingDebts.reduce((s, x) => s + x.pendingAmount, 0),
      pendingCount: pendingDebts.length,
      pendingAmount: pendingDebts.reduce((s, x) => s + x.pendingAmount, 0),
      todayPendingCount: todayPending.length,
      todayPendingAmount: todayPending.reduce((s, x) => s + x.pendingAmount, 0),
      qarzaCount: qarzaDebts.length,
      qarzaAmount: qarzaDebts.reduce((s, x) => s + x.pendingAmount, 0),
    },
    tables: tableRows,
    recent,
    debts,
    pendingDebts: debts,
    qarzaDebts: qarzaList,
    charts: {
      revenue: [...dailyMap.entries()].map(([date, v]) => ({ date, value: v.revenue })),
      customers: [...dailyMap.entries()].map(([date, v]) => ({ date, value: v.customers.size })),
    },
    preset: safePreset,
    currency: store.settings.currency,
    billingMethod: store.settings.billingMethod,
    clubName: store.settings.clubName,
  };
}

function report(preset: DatePreset) {
  const store = load();
  const range = rangeFromPreset(preset);
  const sessions = store.sessions.filter((s) => {
    if (s.status !== "CLOSED") return false;
    const t = new Date(s.endTime ?? s.startTime);
    return t >= range.from && t <= range.to;
  });
  const expenses = store.expenses.filter((e) => {
    const d = new Date(e.date);
    return d >= range.from && d <= range.to;
  });
  const expenseTotal = expenses.reduce((s, x) => s + x.amount, 0);
  const customerSet = new Set(sessions.map((s) => s.customerId).filter(Boolean));
  const tableStats = new Map<string, { name: string; sessions: number; hours: number; revenue: number }>();
  for (const s of sessions) {
    const table = tableById(s.tableId);
    const cur = tableStats.get(s.tableId) ?? { name: table?.name ?? "Table", sessions: 0, hours: 0, revenue: 0 };
    cur.sessions += 1;
    cur.hours += s.durationMs / 3_600_000;
    cur.revenue += s.paidAmount;
    tableStats.set(s.tableId, cur);
  }
  const dayMap = new Map<string, number>();
  for (const s of sessions) {
    const key = new Date(s.endTime ?? s.startTime).toISOString().slice(0, 10);
    dayMap.set(key, (dayMap.get(key) ?? 0) + s.paidAmount);
  }
  const peak = [
    { label: "12 PM – 3 PM", count: 0, band: "Low" },
    { label: "3 PM – 6 PM", count: 0, band: "Medium" },
    { label: "6 PM – 9 PM", count: 0, band: "High" },
    { label: "9 PM – 12 AM", count: 0, band: "Very High" },
  ];
  for (const s of sessions) {
    const h = new Date(s.startTime).getHours();
    if (h >= 12 && h < 15) peak[0].count++;
    else if (h >= 15 && h < 18) peak[1].count++;
    else if (h >= 18 && h < 21) peak[2].count++;
    else if (h >= 21 || h < 1) peak[3].count++;
  }
  const mostUsed = [...tableStats.values()].sort((a, b) => b.sessions - a.sessions)[0];
  const busiest = [...dayMap.entries()].sort((a, b) => b[1] - a[1])[0];
  const newCustomers = store.customers.filter((c) => {
    const d = new Date(c.createdAt);
    return d >= range.from && d <= range.to;
  }).length;

  const paymentsInRange = store.payments.filter((p) => {
    const d = new Date(p.createdAt);
    return d >= range.from && d <= range.to;
  });
  const revenue = paymentsInRange.reduce((s, p) => s + p.amount, 0);
  let snookerRevenue = 0;
  let productRevenue = 0;
  for (const s of sessions) {
    const split = sessionRevenueSplit(s);
    snookerRevenue += split.snookerCollected;
    productRevenue += split.productCollected;
  }
  snookerRevenue = roundMoney(snookerRevenue);
  productRevenue = roundMoney(productRevenue);
  const paymentByMethodMap = new Map<string, number>();
  for (const p of paymentsInRange) {
    const method = normalizePaymentMethod(p.method);
    paymentByMethodMap.set(method, (paymentByMethodMap.get(method) ?? 0) + p.amount);
  }
  const debts = store.sessions
    .filter((s) => isOutstanding(s))
    .sort((a, b) => b.pendingAmount - a.pendingAmount)
    .map((s) => ({
      id: s.id,
      pendingAmount: s.pendingAmount,
      finalAmount: s.finalAmount,
      paidAmount: s.paidAmount,
      paymentStatus: s.paymentStatus,
      debtBucket: debtBucketOf(s),
      endTime: s.endTime,
      customer: customerById(s.customerId),
      table: tableById(s.tableId),
    }));

  return {
    range,
    totals: {
      customers: customerSet.size,
      sessions: sessions.length,
      hours: sessions.reduce((s, x) => s + x.durationMs, 0) / 3_600_000,
      revenue,
      snookerRevenue,
      productRevenue,
      discounts: sessions.reduce((s, x) => s + x.discount, 0),
      pending: sessions.reduce((s, x) => s + x.pendingAmount, 0),
      net: revenue,
      expenses: expenseTotal,
      profit: revenue - expenseTotal,
      avgDurationMs: sessions.length === 0 ? 0 : sessions.reduce((s, x) => s + x.durationMs, 0) / sessions.length,
      mostUsedTable: mostUsed?.name ?? "—",
      busiestDay: busiest?.[0] ?? "—",
      newCustomers,
      returning: Math.max(0, customerSet.size - newCustomers),
    },
    daily: [...dayMap.entries()].map(([date, value]) => ({ date, value })),
    tables: [...tableStats.values()],
    peak,
    paymentByMethod: [...paymentByMethodMap.entries()]
      .map(([method, amount]) => ({ method, amount }))
      .sort((a, b) => b.amount - a.amount),
    payments: paymentsInRange
      .slice()
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
      .map((p) => ({
        id: p.id,
        amount: p.amount,
        method: normalizePaymentMethod(p.method),
        createdAt: p.createdAt,
        customer: customerById(p.customerId),
        table: p.sessionId
          ? tableById(store.sessions.find((s) => s.id === p.sessionId)?.tableId ?? "")
          : null,
        user: userById(p.userId),
      })),
    debts,
    discountRows: sessions
      .filter((s) => s.discount > 0)
      .slice()
      .sort((a, b) => +new Date(b.endTime ?? b.startTime) - +new Date(a.endTime ?? a.startTime))
      .map((s) => ({
        id: s.id,
        discount: s.discount,
        discountReason: s.discountReason,
        automaticAmount: s.automaticAmount,
        finalAmount: s.finalAmount,
        endTime: s.endTime,
        startTime: s.startTime,
        customer: customerById(s.customerId),
        table: tableById(s.tableId),
      })),
    sessions: sessions.map(decorateSession),
    expenses,
  };
}

function customerStats(customerId: string) {
  const sessions = load().sessions.filter((s) => s.customerId === customerId && s.status === "CLOSED");
  const last = sessions.sort((a, b) => +new Date(b.endTime ?? b.startTime) - +new Date(a.endTime ?? a.startTime))[0];
  return {
    totalSessions: sessions.length,
    totalMs: sessions.reduce((s, x) => s + x.durationMs, 0),
    totalSpent: sessions.reduce((s, x) => s + x.paidAmount, 0),
    pending: sessions.reduce((s, x) => s + x.pendingAmount, 0),
    lastVisit: last?.endTime ?? last?.startTime ?? null,
  };
}

export function demoLogin(email: string, password: string): DemoUser {
  const e = email.toLowerCase().trim();
  const store = load();
  const u = store.users.find((x) => x.email.toLowerCase() === e);
  if (!u) throw new Error("Invalid email or password");
  if (!u.active) throw new Error("This account is blocked. Contact the owner.");
  const expected = u.password || (u.role === "ADMIN" ? "admin123" : "staff123");
  if (password !== expected) throw new Error("Invalid email or password");
  return { id: u.id, name: u.name, email: u.email, role: u.role === "ADMIN" ? "ADMIN" : "STAFF" };
}

export function persistDemoSession(user: DemoUser) {
  localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
  document.cookie = `${DEMO_COOKIE}=1; Path=/; Max-Age=${60 * 60 * 24 * 7}; SameSite=Lax`;
}

export function clearDemoSession() {
  localStorage.removeItem(DEMO_USER_KEY);
  document.cookie = `${DEMO_COOKIE}=; Path=/; Max-Age=0`;
}

export function readDemoUser(): DemoUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DEMO_USER_KEY);
    return raw ? (JSON.parse(raw) as DemoUser) : null;
  } catch {
    return null;
  }
}

function fail(error: string) {
  return { ok: false as const, error };
}

function ok<T>(data: T) {
  return { ok: true as const, data };
}

export function handleDemoRequest(url: string, init?: RequestInit) {
  const store = load();
  const method = (init?.method || "GET").toUpperCase();
  const parsed = new URL(url, "http://demo.local");
  const path = parsed.pathname;
  const q = parsed.searchParams;
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  const user = currentUser();

  if (path === "/api/dashboard" && method === "GET") {
    const preset = (q.get("preset") as DatePreset) || "today";
    return ok(dashboard(preset));
  }
  if (path === "/api/settings" && method === "GET") return ok({ settings: store.settings });
  if (path === "/api/settings" && method === "PATCH") {
    Object.assign(store.settings, body);
    log(`${user.name} updated club settings`);
    persist();
    return ok({ settings: store.settings });
  }
  if (path === "/api/tables" && method === "GET") return ok({ tables: store.tables });
  if (path === "/api/tables" && method === "POST") {
    const table: Table = {
      id: nid("tbl"),
      name: String(body.name || "Table"),
      type: String(body.type || "Standard"),
      hourlyRate: Number(body.hourlyRate ?? store.settings.defaultHourlyRate),
      status: String(body.status || "AVAILABLE"),
      notes: body.notes ? String(body.notes) : null,
      sortOrder: Number(body.sortOrder ?? 99),
    };
    store.tables.push(table);
    log(`${user.name} created ${table.name}`);
    persist();
    return ok({ table });
  }
  const tableMatch = path.match(/^\/api\/tables\/([^/]+)$/);
  if (tableMatch && method === "PATCH") {
    if (user.role !== "ADMIN") return fail("Owner only");
    const table = store.tables.find((t) => t.id === tableMatch[1]);
    if (!table) return fail("Not found");
    const hasOpen = store.sessions.some((s) => s.tableId === table.id && isOpenSession(s));
    const nextStatus = body.status != null ? String(body.status) : table.status;
    if (hasOpen && (nextStatus === "MAINTENANCE" || nextStatus === "AVAILABLE")) {
      // Keep PLAYING while a live session is running
      if (nextStatus === "MAINTENANCE") {
        return fail("Stop the live session before setting Maintenance");
      }
    }
    const nextRate = body.hourlyRate != null ? Number(body.hourlyRate) : table.hourlyRate;
    Object.assign(table, {
      name: body.name ?? table.name,
      type: body.type ?? table.type,
      hourlyRate: nextRate,
      status: hasOpen ? "PLAYING" : nextStatus,
      notes: body.notes !== undefined ? (body.notes ? String(body.notes) : null) : table.notes,
    });
    // Keep live sessions on this table in sync (no need to stop/restart)
    if (body.hourlyRate != null) {
      for (const s of store.sessions) {
        if (s.tableId === table.id && isOpenSession(s)) s.hourlyRate = nextRate;
      }
    }
    persist();
    return ok({ table });
  }
  if (tableMatch && method === "DELETE") {
    if (user.role !== "ADMIN") return fail("Owner only");
    const id = tableMatch[1];
    const table = store.tables.find((t) => t.id === id);
    if (!table) return fail("Table not found");
    if (store.sessions.some((s) => s.tableId === id && isOpenSession(s))) {
      return fail("Table is in use. Close the session first.");
    }
    pushDeleted({
      kind: "TABLE",
      title: table.name,
      summary: `Deleted table ${table.name}`,
      amount: 0,
      payload: { table: structuredClone(table) },
    });
    store.tables = store.tables.filter((t) => t.id !== id);
    log(`${user.name} deleted table ${table.name}`);
    persist();
    return ok({ ok: true });
  }
  if (path === "/api/customers" && method === "GET") {
    const search = (q.get("q") || "").toLowerCase();
    const customers = store.customers
      .filter((c) => !search || c.name.toLowerCase().includes(search) || (c.phone ?? "").includes(search))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ ...c, stats: customerStats(c.id) }));
    return ok({ customers });
  }
  if (path === "/api/customers" && method === "POST") {
    const customer: Customer = {
      id: nid("cus"),
      name: String(body.name || "Customer"),
      phone: body.phone ? String(body.phone) : null,
      notes: body.notes ? String(body.notes) : null,
      createdAt: iso(new Date()),
    };
    store.customers.push(customer);
    persist();
    return ok({ customer });
  }
  const customerMatch = path.match(/^\/api\/customers\/([^/]+)$/);
  if (customerMatch && method === "PATCH") {
    if (user.role !== "ADMIN") return fail("Owner only");
    const customer = store.customers.find((c) => c.id === customerMatch[1]);
    if (!customer) return fail("Customer not found");
    if (body.name != null) {
      const name = String(body.name).trim();
      if (!name) return fail("Customer name is required");
      customer.name = name;
    }
    if (body.phone !== undefined) {
      customer.phone = body.phone ? String(body.phone).trim() : null;
    }
    if (body.notes !== undefined) {
      customer.notes = body.notes ? String(body.notes) : null;
    }
    log(`${user.name} updated customer ${customer.name}`);
    persist();
    return ok({ customer });
  }
  if (customerMatch && method === "DELETE") {
    if (user.role !== "ADMIN") return fail("Admin only");
    const id = customerMatch[1];
    const hasSessions = store.sessions.some((s) => s.customerId === id);
    if (hasSessions) {
      // Soft-remove from list by deleting; keep history orphan-safe via null customer
      store.sessions.forEach((s) => {
        if (s.customerId === id) s.customerId = null;
      });
    }
    store.customers = store.customers.filter((c) => c.id !== id);
    log(`${user.name} deleted a customer`);
    persist();
    return ok({ ok: true });
  }
  if (path === "/api/products" && method === "GET") {
    return ok({
      products: store.products.map((p) => ({
        ...p,
        costPrice: p.costPrice || 0,
      })),
      summary: productSummary(store),
    });
  }
  if (path === "/api/products" && method === "POST") {
    const product: Product = {
      id: nid("prd"),
      name: String(body.name || "Item"),
      price: Number(body.price || 0),
      costPrice: Number(body.costPrice || 0),
      category: String(body.category || "Drinks"),
      stock: Number(body.stock ?? 0),
    };
    store.products.push(product);
    persist();
    return ok({ product });
  }
  // Handle /api/products/sell before /api/products/:id so "sell" is not treated as a product id
  if (path === "/api/products/sell" && method === "POST") {
    const qty = Math.max(1, Number(body.quantity || 1));
    const manualName = String(body.manualName || "").trim();
    const manualPrice = Number(body.manualPrice);
    let product = body.productId
      ? store.products.find((p) => p.id === body.productId)
      : undefined;

    if (!product && manualName && Number.isFinite(manualPrice) && manualPrice >= 0) {
      product = store.products.find((p) => p.name === manualName && p.category === "Manual");
      if (!product) {
        product = {
          id: nid("prd"),
          name: manualName,
          price: manualPrice,
          costPrice: 0,
          category: "Manual",
          stock: 9999,
        };
        store.products.push(product);
      } else {
        product.price = manualPrice;
      }
    }

    if (!product) return fail("Product not found");
    const unitPrice = manualName && Number.isFinite(manualPrice) ? manualPrice : product.price;
    const sale: Sale = {
      id: nid("sale"),
      productId: product.id,
      sessionId: body.sessionId ? String(body.sessionId) : null,
      quantity: qty,
      unitPrice,
      unitCost: product.costPrice || 0,
      total: unitPrice * qty,
      product: { name: product.name },
    };
    store.sales.push(sale);
    product.stock = Math.max(0, product.stock - qty);
    persist();
    return ok({ sale });
  }
  if (path === "/api/products/sell" && method === "DELETE") {
    const saleId = String(body.saleId || body.id || "");
    if (!saleId) return fail("Sale id required");
    const sale = store.sales.find((s) => s.id === saleId);
    if (!sale) return fail("Sale not found");
    const product = store.products.find((p) => p.id === sale.productId);
    if (product) product.stock += sale.quantity;
    store.sales = store.sales.filter((s) => s.id !== saleId);
    log(`${user.name} removed sale ${sale.product?.name ?? "item"}`);
    persist();
    return ok({ ok: true });
  }
  const productMatch = path.match(/^\/api\/products\/([^/]+)$/);
  if (productMatch && method === "DELETE") {
    if (user.role !== "ADMIN") return fail("Admin only");
    const id = productMatch[1];
    if (id === "sell") return fail("Invalid product");
    store.products = store.products.filter((p) => p.id !== id);
    log(`${user.name} deleted a product`);
    persist();
    return ok({ ok: true });
  }
  if (path === "/api/sessions" && method === "GET") {
    const status = q.get("status");
    const payment = q.get("payment");
    const search = (q.get("q") || "").toLowerCase();
    const from = q.get("from");
    const to = q.get("to");
    const sessions = store.sessions
      .filter((s) => {
        if (status === "ACTIVE") {
          if (!isOpenSession(s)) return false;
        } else if (status && s.status !== status) return false;
        if (payment && s.paymentStatus !== payment) return false;
        if (from && new Date(s.startTime) < new Date(from)) return false;
        if (to && new Date(s.startTime) > new Date(to)) return false;
        if (search) {
          const customer = customerById(s.customerId)?.name.toLowerCase() ?? "";
          const table = tableById(s.tableId)?.name.toLowerCase() ?? "";
          if (!customer.includes(search) && !table.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => +new Date(b.startTime) - +new Date(a.startTime))
      .slice(0, 400)
      .map(decorateSession);
    return ok({ sessions, currency: store.settings.currency });
  }
  if (path === "/api/sessions" && method === "POST") {
    if (body.action === "start") {
      const table = store.tables.find((t) => t.id === body.tableId);
      if (!table) return fail("Table not found");
      if (table.status === "MAINTENANCE") return fail("Table is under maintenance");
      const alreadyOpen = store.sessions.find((s) => s.tableId === table.id && isOpenSession(s));
      if (alreadyOpen) return fail("Table is already in use");
      if (table.status === "PLAYING") table.status = "AVAILABLE";
      let customerId = body.customerId ? String(body.customerId) : null;
      if (!customerId && body.customerName) {
        const created: Customer = {
          id: nid("cus"),
          name: String(body.customerName),
          phone: body.customerPhone ? String(body.customerPhone) : null,
          notes: null,
          createdAt: iso(new Date()),
        };
        store.customers.push(created);
        customerId = created.id;
      }
      let start = new Date();
      if (body.startTime) {
        const custom = new Date(String(body.startTime));
        if (Number.isNaN(custom.getTime())) return fail("Invalid start time");
        if (custom.getTime() > Date.now() + 120_000) return fail("Start time cannot be in the future");
        // Ignore near-now values — use exact now for a live timer
        if (Date.now() - custom.getTime() > 90_000) start = custom;
      }
      const session: Session = {
        id: nid("ses"),
        customerId,
        tableId: table.id,
        startTime: iso(start),
        endTime: null,
        durationMs: 0,
        hourlyRate: table.hourlyRate,
        automaticAmount: 0,
        discount: 0,
        discountReason: null,
        manualAdjustment: 0,
        finalAmount: 0,
        paidAmount: 0,
        pendingAmount: 0,
        paymentStatus: "UNPAID",
        debtBucket: "NONE",
        status: "ACTIVE",
        pausedAt: null,
        pausedMs: 0,
        notes: null,
      };
      store.sessions.push(session);
      table.status = "PLAYING";
      log(`${user.name} started ${table.name}`);
      persist();
      return ok({ session: decorateSession(session) });
    }
    if (body.action === "pause") {
      const session = store.sessions.find((s) => s.id === body.sessionId);
      if (!session || !isOpenSession(session)) return fail("Open session not found");
      if (session.status === "PAUSED") {
        return ok({ session: decorateSession(session) });
      }
      session.status = "PAUSED";
      session.pausedAt = iso(new Date());
      log(`${user.name} stopped timer on ${tableById(session.tableId)?.name ?? "table"}`);
      persist();
      return ok({ session: decorateSession(session) });
    }
    if (body.action === "resume") {
      const session = store.sessions.find((s) => s.id === body.sessionId);
      if (!session || session.status !== "PAUSED") return fail("Paused session not found");
      const pausedAt = session.pausedAt ? new Date(session.pausedAt).getTime() : Date.now();
      session.pausedMs = (session.pausedMs || 0) + Math.max(0, Date.now() - pausedAt);
      session.pausedAt = null;
      session.status = "ACTIVE";
      log(`${user.name} resumed ${tableById(session.tableId)?.name ?? "table"}`);
      persist();
      return ok({ session: decorateSession(session) });
    }
    if (body.action === "close") {
      const session = store.sessions.find((s) => s.id === body.sessionId);
      if (!session || !isOpenSession(session)) return fail("Open session not found");
      const now = new Date();
      const pause = sessionPause(session);
      const calc = calculateBill(
        new Date(session.startTime),
        now,
        session.hourlyRate,
        store.settings.billingMethod,
        pause.pausedMs,
        pause.pausedAt,
      );
      const extras = sessionSales(session.id).reduce((s, x) => s + x.total, 0);
      const discount = roundMoney(Number(body.discount || 0));
      const snookerFinal = applyAdjustments(calc.automaticAmount, discount, 0);
      const finalAmount = snookerFinal + extras;
      const paidAmount = roundMoney(Number(body.paidAmount || 0));
      const payMethod = normalizePaymentMethod(body.paymentMethod);
      const contact = resolveCloseContact(body, session.customerId);
      if (!hasCustomerContact(contact.name, contact.phone)) {
        return fail("Customer name or phone is required to close");
      }
      // Ensure a customer record exists so qarza / history keep name + phone
      {
        const name = contact.name || "Walk-in";
        const phone = contact.phone || null;
        if (session.customerId) {
          const existing = store.customers.find((c) => c.id === session.customerId);
          if (existing) {
            if (contact.name) existing.name = name;
            if (contact.phone) existing.phone = phone;
          }
        } else {
          const created: Customer = {
            id: nid("cus"),
            name,
            phone,
            notes: null,
            createdAt: iso(now),
          };
          store.customers.push(created);
          session.customerId = created.id;
        }
      }
      const end = pause.pausedAt ?? now;
      session.endTime = iso(end);
      session.durationMs = Math.round(calc.durationMs);
      session.automaticAmount = calc.automaticAmount;
      session.discount = discount;
      session.discountReason =
        discount > 0
          ? String(body.adjustmentReason || body.discountReason || "").trim() || null
          : null;
      session.finalAmount = finalAmount;
      session.paidAmount = paidAmount;
      session.pendingAmount = roundMoney(Math.max(0, finalAmount - paidAmount));
      session.paymentStatus = derivePaymentStatus(finalAmount, paidAmount, discount);
      session.debtBucket = resolveDebtBucket(session.pendingAmount, body.debtBucket);
      session.status = "CLOSED";
      session.pausedAt = null;
      session.notes = body.notes ? String(body.notes) : null;
      const table = tableById(session.tableId);
      if (table) table.status = "AVAILABLE";
      if (paidAmount > 0) {
        store.payments.unshift({
          id: nid("pay"),
          sessionId: session.id,
          customerId: session.customerId,
          userId: user.id,
          amount: paidAmount,
          method: payMethod,
          createdAt: iso(now),
        });
      }
      log(
        `${user.name} closed ${table?.name ?? "table"}` +
          (session.pendingAmount > 0
            ? ` · ${session.debtBucket.toLowerCase()} Rs.${session.pendingAmount}`
            : ""),
      );
      persist();
      return ok({ session: decorateSession(session) });
    }
    if (body.action === "nextGame") {
      // Close current game → stack unpaid as loser-behind (pending), then start fresh on same table
      const session = store.sessions.find((s) => s.id === body.sessionId);
      if (!session || !isOpenSession(session)) return fail("Open session not found");
      const now = new Date();
      const pause = sessionPause(session);
      const calc = calculateBill(
        new Date(session.startTime),
        now,
        session.hourlyRate,
        store.settings.billingMethod,
        pause.pausedMs,
        pause.pausedAt,
      );
      const extras = sessionSales(session.id).reduce((s, x) => s + x.total, 0);
      const discount = roundMoney(Number(body.discount || 0));
      const snookerFinal = applyAdjustments(calc.automaticAmount, discount, 0);
      const finalAmount = snookerFinal + extras;
      const paidAmount = roundMoney(Number(body.paidAmount || 0));
      const payMethod = normalizePaymentMethod(body.paymentMethod);
      const contact = resolveCloseContact(body, session.customerId);
      if (!hasCustomerContact(contact.name, contact.phone)) {
        return fail("Customer name or phone is required for next game / pending");
      }
      {
        const name = contact.name || "Walk-in";
        const phone = contact.phone || null;
        if (session.customerId) {
          const existing = store.customers.find((c) => c.id === session.customerId);
          if (existing) {
            if (contact.name) existing.name = name;
            if (contact.phone) existing.phone = phone;
          }
        } else {
          const created: Customer = {
            id: nid("cus"),
            name,
            phone,
            notes: null,
            createdAt: iso(now),
          };
          store.customers.push(created);
          session.customerId = created.id;
        }
      }

      const end = pause.pausedAt ?? now;
      session.endTime = iso(end);
      session.durationMs = Math.round(calc.durationMs);
      session.automaticAmount = calc.automaticAmount;
      session.discount = discount;
      session.discountReason =
        discount > 0
          ? String(body.adjustmentReason || body.discountReason || "").trim() || null
          : null;
      session.finalAmount = finalAmount;
      session.paidAmount = paidAmount;
      session.pendingAmount = roundMoney(Math.max(0, finalAmount - paidAmount));
      session.paymentStatus = derivePaymentStatus(finalAmount, paidAmount, discount);
      session.debtBucket = resolveDebtBucket(
        session.pendingAmount,
        body.debtBucket ?? "PENDING",
      );
      session.status = "CLOSED";
      session.pausedAt = null;
      const behindNote = "Loser behind — next game";
      session.notes = body.notes
        ? `${String(body.notes)} · ${behindNote}`
        : behindNote;

      if (paidAmount > 0) {
        store.payments.unshift({
          id: nid("pay"),
          sessionId: session.id,
          customerId: session.customerId,
          userId: user.id,
          amount: paidAmount,
          method: payMethod,
          createdAt: iso(now),
        });
      }

      const table = tableById(session.tableId);
      const nextSession: Session = {
        id: nid("ses"),
        customerId: session.customerId,
        tableId: session.tableId,
        startTime: iso(now),
        endTime: null,
        durationMs: 0,
        hourlyRate: table?.hourlyRate ?? session.hourlyRate,
        automaticAmount: 0,
        discount: 0,
        discountReason: null,
        manualAdjustment: 0,
        finalAmount: 0,
        paidAmount: 0,
        pendingAmount: 0,
        paymentStatus: "UNPAID",
        debtBucket: "NONE",
        status: "ACTIVE",
        pausedAt: null,
        pausedMs: 0,
        notes: "Next game after loser behind",
      };
      store.sessions.push(nextSession);
      if (table) table.status = "PLAYING";

      const behind = session.pendingAmount;
      log(
        `${user.name} next game on ${table?.name ?? "table"}` +
          (behind > 0 ? ` · loser behind Rs.${behind}` : ""),
      );
      persist();
      return ok({
        closed: decorateSession(session),
        session: decorateSession(nextSession),
        loserBehind: behind,
      });
    }
    if (body.action === "updateCustomer") {
      if (user.role !== "ADMIN") return fail("Owner only");
      const session = store.sessions.find((s) => s.id === body.sessionId);
      if (!session) return fail("Session not found");
      const name = String(body.customerName || "").trim();
      const phone = body.customerPhone != null && String(body.customerPhone).trim()
        ? String(body.customerPhone).trim()
        : null;
      if (!name) return fail("Customer name is required");
      if (session.customerId) {
        const existing = store.customers.find((c) => c.id === session.customerId);
        if (!existing) return fail("Customer not found");
        existing.name = name;
        existing.phone = phone;
      } else {
        const created: Customer = {
          id: nid("cus"),
          name,
          phone,
          notes: null,
          createdAt: iso(new Date()),
        };
        store.customers.push(created);
        session.customerId = created.id;
      }
      log(`${user.name} updated customer on session`);
      persist();
      return ok({ session: decorateSession(session) });
    }
    if (body.action === "voidClosed") {
      if (user.role !== "ADMIN") return fail("Owner only");
      const session = store.sessions.find((s) => s.id === body.sessionId);
      if (!session || session.status !== "CLOSED") return fail("Closed session not found");
      const sid = session.id;
      archiveBillDeletion(sid, `Voided bill / qarza on ${tableById(session.tableId)?.name ?? "table"}`);
      store.payments = store.payments.filter((p) => p.sessionId !== sid);
      store.sales = store.sales.filter((s) => s.sessionId !== sid);
      store.sessions = store.sessions.filter((s) => s.id !== sid);
      log(`${user.name} voided closed bill / qarza on ${tableById(session.tableId)?.name ?? "table"}`);
      persist();
      return ok({ ok: true });
    }
    if (body.action === "moveToQarza") {
      if (user.role !== "ADMIN") return fail("Owner only");
      const session = store.sessions.find((s) => s.id === body.sessionId);
      if (!session || !isOutstanding(session)) return fail("Pending bill not found");
      session.debtBucket = "QARZA";
      log(
        `${user.name} moved ${tableById(session.tableId)?.name ?? "table"} pending Rs.${session.pendingAmount} to qarza`,
      );
      persist();
      return ok({ session: decorateSession(session) });
    }
    if (body.action === "manual") {
      const table = store.tables.find((t) => t.id === body.tableId);
      if (!table) return fail("Table not found");
      const start = new Date(String(body.startTime ?? ""));
      const end = new Date(String(body.endTime ?? ""));
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return fail("Invalid date/time");
      if (end.getTime() <= start.getTime()) return fail("End time must be after start time");
      let customerId = body.customerId ? String(body.customerId) : null;
      const contact = resolveCloseContact(body, customerId);
      const calc = calculateBill(start, end, table.hourlyRate, store.settings.billingMethod);
      const discount = roundMoney(Number(body.discount || 0));
      // Honor exact bill amount entered by staff (avoids 470 → 467 minute rounding)
      const exactBill =
        body.billAmount != null && Number.isFinite(Number(body.billAmount))
          ? roundMoney(Math.max(0, Number(body.billAmount)))
          : null;
      const automaticAmount = exactBill ?? calc.automaticAmount;
      const snookerFinal = applyAdjustments(automaticAmount, discount, 0);
      const finalAmount = snookerFinal;
      const paidAmount = roundMoney(Number(body.paidAmount ?? finalAmount));
      const pendingAmount = roundMoney(Math.max(0, finalAmount - paidAmount));
      if (pendingAmount > 0 && !hasCustomerContact(contact.name, contact.phone)) {
        return fail("Customer name or phone is required for pending");
      }
      if (!customerId && hasCustomerContact(contact.name, contact.phone)) {
        const created: Customer = {
          id: nid("cus"),
          name: contact.name || "Walk-in",
          phone: contact.phone || null,
          notes: null,
          createdAt: iso(new Date()),
        };
        store.customers.push(created);
        customerId = created.id;
      }
      const payMethod = normalizePaymentMethod(body.paymentMethod);
      const session: Session = {
        id: nid("ses"),
        customerId,
        tableId: table.id,
        startTime: iso(start),
        endTime: iso(end),
        durationMs: Math.round(calc.durationMs),
        hourlyRate: table.hourlyRate,
        automaticAmount,
        discount,
        discountReason:
          discount > 0
            ? String(body.adjustmentReason || body.discountReason || body.notes || "").trim() || null
            : null,
        manualAdjustment: 0,
        finalAmount,
        paidAmount,
        pendingAmount,
        paymentStatus: derivePaymentStatus(finalAmount, paidAmount, discount),
        debtBucket: resolveDebtBucket(pendingAmount, body.debtBucket),
        status: "CLOSED",
        pausedAt: null,
        pausedMs: 0,
        notes: body.notes ? String(body.notes) : "Manual entry",
      };
      store.sessions.push(session);
      if (paidAmount > 0) {
        store.payments.unshift({
          id: nid("pay"),
          sessionId: session.id,
          customerId,
          userId: user.id,
          amount: paidAmount,
          method: payMethod,
          createdAt: iso(end),
        });
      }
      log(`${user.name} added past session on ${table.name}`);
      persist();
      return ok({ session: decorateSession(session) });
    }
    return fail("Unknown action");
  }
  if (path === "/api/payments" && method === "GET") {
    return ok({
      payments: store.payments
        .slice()
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
        .slice(0, 300)
        .map((p) => {
          const session = p.sessionId ? store.sessions.find((s) => s.id === p.sessionId) : null;
          const sales = p.sessionId ? sessionSales(p.sessionId) : [];
          return {
            ...p,
            customer: customerById(p.customerId),
            session: session
              ? {
                  id: session.id,
                  table: { name: tableById(session.tableId)?.name ?? "Table" },
                  startTime: session.startTime,
                  endTime: session.endTime,
                  durationMs: session.durationMs,
                  automaticAmount: session.automaticAmount,
                  discount: session.discount,
                  discountReason: session.discountReason,
                  manualAdjustment: session.manualAdjustment,
                  finalAmount: session.finalAmount,
                  paidAmount: session.paidAmount,
                  pendingAmount: session.pendingAmount,
                  paymentStatus: session.paymentStatus,
                  sales,
                }
              : null,
            user: { name: userById(p.userId)?.name ?? "Staff" },
          };
        }),
      pending: store.sessions
        .filter((s) => isOutstanding(s) && debtBucketOf(s) === "PENDING")
        .sort((a, b) => +new Date(b.endTime ?? b.startTime) - +new Date(a.endTime ?? a.startTime))
        .map((s) => {
          const customer = customerById(s.customerId);
          return {
            ...s,
            debtBucket: debtBucketOf(s),
            customerId: s.customerId,
            customer: customer
              ? { id: customer.id, name: customer.name, phone: customer.phone }
              : null,
            table: tableById(s.tableId),
            sales: sessionSales(s.id),
          };
        }),
      qarza: store.sessions
        .filter((s) => isOutstanding(s) && debtBucketOf(s) === "QARZA")
        .sort((a, b) => +new Date(b.endTime ?? b.startTime) - +new Date(a.endTime ?? a.startTime))
        .map((s) => {
          const customer = customerById(s.customerId);
          return {
            ...s,
            debtBucket: debtBucketOf(s),
            customerId: s.customerId,
            customer: customer
              ? { id: customer.id, name: customer.name, phone: customer.phone }
              : null,
            table: tableById(s.tableId),
            sales: sessionSales(s.id),
          };
        }),
    });
  }
  if (path === "/api/payments" && method === "POST") {
    const session = store.sessions.find((s) => s.id === body.sessionId);
    if (!session) return fail("Session not found");
    if (body.discount != null) {
      const discount = roundMoney(Math.max(0, Number(body.discount) || 0));
      const extras = sessionSales(session.id).reduce((s, x) => s + x.total, 0);
      const snookerFinal = applyAdjustments(
        session.automaticAmount,
        discount,
        session.manualAdjustment || 0,
      );
      session.discount = discount;
      session.finalAmount = roundMoney(snookerFinal + extras);
      if (body.adjustmentReason != null || body.discountReason != null) {
        session.discountReason =
          discount > 0
            ? String(body.adjustmentReason || body.discountReason || "").trim() || null
            : null;
      } else if (discount <= 0) {
        session.discountReason = null;
      }
    }
    const due = roundMoney(Math.max(0, session.finalAmount - session.paidAmount));
    const amount = roundMoney(Math.max(0, Math.min(due, Number(body.amount) || 0)));
    if (amount <= 0 && body.discount == null) return fail("Enter amount or discount");
    if (amount > 0) {
      session.paidAmount = roundMoney(session.paidAmount + amount);
      store.payments.unshift({
        id: nid("pay"),
        sessionId: session.id,
        customerId: session.customerId,
        userId: user.id,
        amount,
        method: normalizePaymentMethod(body.method || body.paymentMethod),
        createdAt: iso(new Date()),
      });
    }
    session.pendingAmount = roundMoney(Math.max(0, session.finalAmount - session.paidAmount));
    session.paymentStatus = derivePaymentStatus(session.finalAmount, session.paidAmount, session.discount);
    session.debtBucket = resolveDebtBucket(
      session.pendingAmount,
      session.pendingAmount > 0 ? session.debtBucket || "PENDING" : "NONE",
    );
    persist();
    return ok({ ok: true });
  }
  const paymentMatch = path.match(/^\/api\/payments\/([^/]+)$/);
  if (paymentMatch && method === "PATCH") {
    if (user.role !== "ADMIN") return fail("Owner only");
    const payment = store.payments.find((p) => p.id === paymentMatch[1]);
    if (!payment) return fail("Payment not found");

    // Undo mistaken receive → remove payment, put amount back to pending
    if (body.action === "undo") {
      const amount = payment.amount;
      const sid = payment.sessionId;
      const sessionSnap = sid ? store.sessions.find((s) => s.id === sid) : null;
      pushDeleted({
        kind: "PAYMENT_UNDO",
        title: `${customerById(payment.customerId)?.name ?? "Walk-in"} · undo payment`,
        summary: `Payment Rs.${amount} undone → pending`,
        amount,
        payload: {
          payment: structuredClone(payment),
          sessionBefore: sessionSnap
            ? {
                id: sessionSnap.id,
                paidAmount: sessionSnap.paidAmount,
                pendingAmount: sessionSnap.pendingAmount,
                paymentStatus: sessionSnap.paymentStatus,
                debtBucket: sessionSnap.debtBucket,
                discount: sessionSnap.discount,
                discountReason: sessionSnap.discountReason,
                finalAmount: sessionSnap.finalAmount,
              }
            : null,
        },
      });
      store.payments = store.payments.filter((p) => p.id !== payment.id);
      if (sid) {
        const session = store.sessions.find((s) => s.id === sid);
        if (session) {
          session.paidAmount = roundMoney(Math.max(0, session.paidAmount - amount));
          session.pendingAmount = roundMoney(Math.max(0, session.finalAmount - session.paidAmount));
          session.paymentStatus = derivePaymentStatus(
            session.finalAmount,
            session.paidAmount,
            session.discount,
          );
          session.debtBucket = resolveDebtBucket(session.pendingAmount, "PENDING");
        }
      }
      log(`${user.name} undid payment Rs.${amount} → back to pending`);
      persist();
      return ok({ ok: true, undone: true });
    }

    const oldAmount = payment.amount;
    const oldMethod = payment.method;
    const sessionBeforeEdit = payment.sessionId
      ? store.sessions.find((s) => s.id === payment.sessionId)
      : null;
    const beforeSnap = {
      amount: oldAmount,
      method: oldMethod,
      session: sessionBeforeEdit
        ? {
            id: sessionBeforeEdit.id,
            paidAmount: sessionBeforeEdit.paidAmount,
            pendingAmount: sessionBeforeEdit.pendingAmount,
            paymentStatus: sessionBeforeEdit.paymentStatus,
            debtBucket: sessionBeforeEdit.debtBucket,
            discount: sessionBeforeEdit.discount,
            discountReason: sessionBeforeEdit.discountReason,
            finalAmount: sessionBeforeEdit.finalAmount,
          }
        : null,
    };
    const nextAmount =
      body.amount != null ? roundMoney(Number(body.amount)) : oldAmount;
    if (!Number.isFinite(nextAmount) || nextAmount < 0) return fail("Invalid amount");
    if (body.method != null || body.paymentMethod != null) {
      payment.method = normalizePaymentMethod(body.method || body.paymentMethod);
    }
    payment.amount = nextAmount;
    if (payment.sessionId) {
      const session = store.sessions.find((s) => s.id === payment.sessionId);
      if (session) {
        if (body.discount != null) {
          const discount = roundMoney(Math.max(0, Number(body.discount) || 0));
          const extras = sessionSales(session.id).reduce((s, x) => s + x.total, 0);
          const snookerFinal = applyAdjustments(
            session.automaticAmount,
            discount,
            session.manualAdjustment || 0,
          );
          session.discount = discount;
          session.finalAmount = roundMoney(snookerFinal + extras);
          if (body.adjustmentReason != null || body.discountReason != null) {
            session.discountReason =
              discount > 0
                ? String(body.adjustmentReason || body.discountReason || "").trim() || null
                : null;
          } else if (discount <= 0) {
            session.discountReason = null;
          }
        }
        session.paidAmount = roundMoney(Math.max(0, session.paidAmount - oldAmount + nextAmount));
        session.pendingAmount = roundMoney(Math.max(0, session.finalAmount - session.paidAmount));
        session.paymentStatus = derivePaymentStatus(
          session.finalAmount,
          session.paidAmount,
          session.discount,
        );
        session.debtBucket = resolveDebtBucket(
          session.pendingAmount,
          session.pendingAmount > 0 ? (body.debtBucket ?? session.debtBucket ?? "PENDING") : "NONE",
        );
      }
    }
    pushDeleted({
      kind: "PAYMENT_EDIT",
      title: `${customerById(payment.customerId)?.name ?? "Walk-in"} · edit payment`,
      summary: `Edited payment Rs.${oldAmount} → Rs.${nextAmount}`,
      amount: nextAmount,
      payload: {
        paymentId: payment.id,
        before: beforeSnap,
        after: {
          amount: payment.amount,
          method: payment.method,
        },
      },
    });
    log(`${user.name} edited payment Rs.${oldAmount} → Rs.${nextAmount}`);
    persist();
    return ok({ payment });
  }
  if (paymentMatch && method === "DELETE") {
    if (user.role !== "ADMIN") return fail("Owner only");
    const id = paymentMatch[1];
    const payment = store.payments.find((p) => p.id === id);
    if (!payment) return fail("Payment not found");
    // Void the whole closed bill so revenue + qarza both clear (owner mistake fix)
    const sid = payment.sessionId;
    if (sid) {
      archiveBillDeletion(sid, `Deleted payment Rs.${payment.amount} and related bill`);
    } else {
      pushDeleted({
        kind: "BILL",
        title: `${customerById(payment.customerId)?.name ?? "Walk-in"} · payment`,
        summary: `Deleted payment Rs.${payment.amount}`,
        amount: payment.amount,
        payload: { payments: [structuredClone(payment)], session: null, sales: [] },
      });
    }
    store.payments = store.payments.filter((p) => p.id !== id && p.sessionId !== sid);
    if (sid) {
      store.sales = store.sales.filter((s) => s.sessionId !== sid);
      store.sessions = store.sessions.filter((s) => s.id !== sid);
    }
    log(`${user.name} deleted payment Rs.${payment.amount} and cleared related bill/qarza`);
    persist();
    return ok({ ok: true });
  }
  if (path === "/api/expenses" && method === "GET") {
    return ok({
      expenses: store.expenses
        .slice()
        .sort((a, b) => +new Date(b.date) - +new Date(a.date))
        .map((e) => ({ ...e, user: { name: userById(e.userId)?.name ?? "Admin" } })),
    });
  }
  if (path === "/api/expenses" && method === "POST") {
    const expense: Expense = {
      id: nid("exp"),
      category: String(body.category || "OTHER"),
      amount: Number(body.amount || 0),
      note: body.note ? String(body.note) : null,
      date: body.date ? iso(new Date(String(body.date))) : iso(new Date()),
      userId: user.id,
    };
    store.expenses.unshift(expense);
    log(`${user.name} added ${expense.category} expense Rs.${expense.amount}`);
    persist();
    return ok({ expense });
  }
  const expenseMatch = path.match(/^\/api\/expenses\/([^/]+)$/);
  if (expenseMatch && method === "DELETE") {
    if (user.role !== "ADMIN") return fail("Admin only");
    const expense = store.expenses.find((e) => e.id === expenseMatch[1]);
    if (expense) {
      pushDeleted({
        kind: "EXPENSE",
        title: `${expense.category} expense`,
        summary: expense.note || `Expense Rs.${expense.amount}`,
        amount: expense.amount,
        payload: { expense: structuredClone(expense) },
      });
    }
    store.expenses = store.expenses.filter((e) => e.id !== expenseMatch[1]);
    log(`${user.name} deleted an expense`);
    persist();
    return ok({ ok: true });
  }
  if (path === "/api/staff" && method === "GET") {
    return ok({
      users: store.users.map(({ password: _p, ...rest }) => rest),
    });
  }
  if (path === "/api/staff" && method === "POST") {
    if (user.role !== "ADMIN") return fail("Admin only");
    const email = String(body.email || "").toLowerCase().trim();
    if (store.users.some((u) => u.email === email)) return fail("Email already exists");
    const created: Staff = {
      id: nid("usr"),
      name: String(body.name || "Staff"),
      email,
      role: body.role === "ADMIN" ? "ADMIN" : "STAFF",
      active: true,
      password: String(body.password || "staff123"),
      createdAt: iso(new Date()),
    };
    store.users.push(created);
    log(`${user.name} added staff ${created.name}`);
    persist();
    const { password: _p, ...safe } = created;
    return ok({ user: safe });
  }
  const staffMatch = path.match(/^\/api\/staff\/([^/]+)$/);
  if (staffMatch && method === "PATCH") {
    if (user.role !== "ADMIN") return fail("Admin only");
    const staff = store.users.find((u) => u.id === staffMatch[1]);
    if (!staff) return fail("Staff not found");
    if (staff.id === user.id && body.active === false) return fail("You cannot block your own account");
    if (body.active != null) staff.active = Boolean(body.active);
    if (body.role === "ADMIN" || body.role === "STAFF") staff.role = String(body.role);
    if (body.name) staff.name = String(body.name);
    if (body.password) staff.password = String(body.password);
    const action =
      body.active === false ? "blocked" : body.active === true ? "unblocked" : "updated";
    log(`${user.name} ${action} ${staff.name}`);
    persist();
    const { password: _p, ...safe } = staff;
    return ok({ user: safe });
  }
  if (staffMatch && method === "DELETE") {
    if (user.role !== "ADMIN") return fail("Admin only");
    const id = staffMatch[1];
    if (id === user.id) return fail("You cannot delete your own account");
    const target = store.users.find((u) => u.id === id);
    if (!target) return fail("Staff not found");
    const adminCount = store.users.filter((u) => u.role === "ADMIN" && u.active).length;
    if (target.role === "ADMIN" && adminCount <= 1) return fail("Cannot delete the last owner");
    store.users = store.users.filter((u) => u.id !== id);
    log(`${user.name} deleted staff ${target.name}`);
    persist();
    return ok({ ok: true });
  }
  if (path === "/api/activity" && method === "GET") {
    return ok({
      logs: store.logs.map((l) => ({ ...l, user: userById(l.userId) })),
    });
  }
  if (path === "/api/deleted-history" && method === "GET") {
    if (user.role !== "ADMIN") return fail("Owner only");
    return ok({
      records: store.deletedHistory
        .slice()
        .sort((a, b) => +new Date(b.deletedAt) - +new Date(a.deletedAt))
        .map((r) => ({
          ...r,
          deletedBy: userById(r.deletedByUserId),
        })),
    });
  }
  if (path === "/api/deleted-history" && method === "POST") {
    if (user.role !== "ADMIN") return fail("Owner only");
    if (body.action !== "restore") return fail("Unknown action");
    const record = store.deletedHistory.find((r) => r.id === body.id);
    if (!record) return fail("Record not found");
    if (record.restoredAt) return fail("Already restored");

    if (record.kind === "BILL") {
      const session = record.payload.session as Session | null;
      const payments = (record.payload.payments as Payment[] | undefined) ?? [];
      const sales = (record.payload.sales as Sale[] | undefined) ?? [];
      const customer = record.payload.customer as Customer | null;
      if (customer && !store.customers.some((c) => c.id === customer.id)) {
        store.customers.push(structuredClone(customer));
      }
      if (session) {
        if (store.sessions.some((s) => s.id === session.id)) return fail("Bill already exists");
        store.sessions.push(structuredClone(session));
      }
      for (const sale of sales) {
        if (!store.sales.some((s) => s.id === sale.id)) store.sales.push(structuredClone(sale));
      }
      for (const pay of payments) {
        if (!store.payments.some((p) => p.id === pay.id)) store.payments.unshift(structuredClone(pay));
      }
    } else if (record.kind === "PAYMENT_UNDO") {
      const payment = record.payload.payment as Payment;
      const sessionBefore = record.payload.sessionBefore as {
        id: string;
        paidAmount: number;
        pendingAmount: number;
        paymentStatus: string;
        debtBucket: DebtBucket;
        discount: number;
        discountReason: string | null;
        finalAmount: number;
      } | null;
      if (!payment) return fail("Missing payment snapshot");
      if (store.payments.some((p) => p.id === payment.id)) return fail("Payment already exists");
      store.payments.unshift(structuredClone(payment));
      if (sessionBefore) {
        const session = store.sessions.find((s) => s.id === sessionBefore.id);
        if (session) {
          session.paidAmount = sessionBefore.paidAmount;
          session.pendingAmount = sessionBefore.pendingAmount;
          session.paymentStatus = sessionBefore.paymentStatus;
          session.debtBucket = sessionBefore.debtBucket;
          session.discount = sessionBefore.discount;
          session.discountReason = sessionBefore.discountReason;
          session.finalAmount = sessionBefore.finalAmount;
        }
      }
    } else if (record.kind === "PAYMENT_EDIT") {
      const paymentId = String(record.payload.paymentId || "");
      const before = record.payload.before as {
        amount: number;
        method: string;
        session: {
          id: string;
          paidAmount: number;
          pendingAmount: number;
          paymentStatus: string;
          debtBucket: DebtBucket;
          discount: number;
          discountReason: string | null;
          finalAmount: number;
        } | null;
      };
      const payment = store.payments.find((p) => p.id === paymentId);
      if (!payment) return fail("Payment not found — cannot undo edit");
      payment.amount = before.amount;
      payment.method = before.method;
      if (before.session) {
        const session = store.sessions.find((s) => s.id === before.session!.id);
        if (session) {
          session.paidAmount = before.session.paidAmount;
          session.pendingAmount = before.session.pendingAmount;
          session.paymentStatus = before.session.paymentStatus;
          session.debtBucket = before.session.debtBucket;
          session.discount = before.session.discount;
          session.discountReason = before.session.discountReason;
          session.finalAmount = before.session.finalAmount;
        }
      }
    } else if (record.kind === "EXPENSE") {
      const expense = record.payload.expense as Expense;
      if (!expense) return fail("Missing expense");
      if (store.expenses.some((e) => e.id === expense.id)) return fail("Expense already exists");
      store.expenses.unshift(structuredClone(expense));
    } else if (record.kind === "TABLE") {
      const table = record.payload.table as Table;
      if (!table) return fail("Missing table");
      if (store.tables.some((t) => t.id === table.id)) return fail("Table already exists");
      const restored = structuredClone(table);
      if (restored.status === "PLAYING") restored.status = "AVAILABLE";
      store.tables.push(restored);
    } else {
      return fail("Unsupported record type");
    }

    record.restoredAt = iso(new Date());
    log(`${user.name} restored deleted history: ${record.title}`);
    persist();
    return ok({ ok: true, record });
  }
  if (path === "/api/reports" && method === "GET") {
    return ok(report((q.get("preset") || "today") as DatePreset));
  }
  if (path === "/api/backup" && method === "GET") return ok(store);
  if (path === "/api/export" && method === "GET") return ok(report((q.get("preset") || "month") as DatePreset));

  return fail("Request failed");
}

export function downloadDemoBackup() {
  const blob = new Blob([JSON.stringify(load(), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "snooker-backup.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

export function downloadDemoCsv() {
  const sessions = report("month").sessions as Array<{
    endTime?: string | null;
    startTime: string;
    table?: { name: string };
    customer?: { name: string } | null;
    durationMs: number;
    automaticAmount: number;
    finalAmount: number;
    paymentStatus: string;
  }>;
  const rows = [
    ["Date", "Table", "Customer", "DurationMs", "AutoBill", "FinalBill", "Payment"],
    ...sessions.map((s) => [
      new Date(s.endTime || s.startTime).toISOString(),
      s.table?.name ?? "",
      s.customer?.name ?? "Walk-in",
      String(s.durationMs),
      String(s.automaticAmount),
      String(s.finalAmount),
      s.paymentStatus,
    ]),
  ];
  const csv = rows.map((r) => r.join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "sessions.csv";
  a.click();
}
