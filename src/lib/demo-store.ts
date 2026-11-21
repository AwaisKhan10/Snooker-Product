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
type Product = { id: string; name: string; price: number; category: string; stock: number };
type Sale = {
  id: string;
  productId: string;
  sessionId: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
  product: { name: string };
};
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
  manualAdjustment: number;
  finalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paymentStatus: string;
  status: string; // ACTIVE | PAUSED | CLOSED
  pausedAt: string | null;
  pausedMs: number;
  notes: string | null;
};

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
};

function nid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function iso(d: Date) {
  return d.toISOString();
}

function shift(days: number, hour: number, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function bill(minutes: number, rate: number) {
  return roundMoney((minutes * rate) / 60);
}

const USERS: DemoUser[] = [
  { id: "usr-admin", name: "Club Owner", email: "admin@snooker.club", role: "ADMIN" },
  { id: "usr-staff", name: "Ahmed Cashier", email: "staff@snooker.club", role: "STAFF" },
];

function seed(): Store {
  const customers: Customer[] = [
    ["Ali Khan", "03001230001"],
    ["Hamza Sheikh", "03001230002"],
    ["Usman Ali", "03001230003"],
    ["Bilal Ahmed", "03001230004"],
    ["Sara Malik", "03001230005"],
    ["Zain Raza", "03001230006"],
    ["Omar Farooq", "03001230007"],
    ["Hassan Iqbal", "03001230008"],
  ].map(([name, phone], i) => ({
    id: `cus-${i + 1}`,
    name,
    phone,
    notes: null,
    createdAt: iso(shift(25 - i, 11)),
  }));

  const rates = [600, 700, 600, 650];
  const tables: Table[] = [1, 2, 3, 4].map((n, i) => ({
    id: `tbl-${n}`,
    name: `Table ${n}`,
    type: n <= 2 ? "Premium" : "Standard",
    hourlyRate: rates[i],
    status: "AVAILABLE",
    notes: null,
    sortOrder: n,
  }));

  const products: Product[] = [
    ["prd-1", "Pepsi", 150, "Drinks", 80],
    ["prd-2", "Water", 80, "Drinks", 120],
    ["prd-3", "Tea", 150, "Drinks", 50],
    ["prd-4", "Coffee", 200, "Drinks", 40],
    ["prd-5", "Chips", 100, "Snacks", 60],
  ].map(([id, name, price, category, stock]) => ({
    id: String(id),
    name: String(name),
    price: Number(price),
    category: String(category),
    stock: Number(stock),
  }));

  const sessions: Session[] = [];
  const payments: Payment[] = [];
  const sales: Sale[] = [];
  let sid = 1;

  for (let day = 20; day >= 0; day--) {
    const count = day === 0 ? 5 : 3 + (day % 3);
    for (let i = 0; i < count; i++) {
      const table = tables[i % tables.length];
      const customer = customers[(day + i) % customers.length];
      const minutes = 45 + ((day + i) * 13) % 80;
      const start = shift(day, 14 + (i * 2) % 7, (i * 11) % 50);
      const end = new Date(start.getTime() + minutes * 60_000);
      const automaticAmount = bill(minutes, table.hourlyRate);
      const discount = i === 1 && day % 4 === 0 ? 100 : 0;
      const extras = i % 3 === 0 ? products[i % products.length].price : 0;
      const finalAmount = automaticAmount - discount + extras;
      const paidKind = i % 7 === 0 ? "none" : i % 5 === 0 ? "partial" : "full";
      const paidAmount = paidKind === "none" ? 0 : paidKind === "partial" ? roundMoney(finalAmount / 2) : finalAmount;
      const pendingAmount = Math.max(0, finalAmount - paidAmount);
      const id = `ses-${sid++}`;
      sessions.push({
        id,
        customerId: customer.id,
        tableId: table.id,
        startTime: iso(start),
        endTime: iso(end),
        durationMs: minutes * 60_000,
        hourlyRate: table.hourlyRate,
        automaticAmount,
        discount,
        manualAdjustment: 0,
        finalAmount,
        paidAmount,
        pendingAmount,
        paymentStatus: derivePaymentStatus(finalAmount, paidAmount, discount),
        status: "CLOSED",
        pausedAt: null,
        pausedMs: 0,
        notes: null,
      });
      if (extras) {
        const product = products[i % products.length];
        sales.push({
          id: `sale-${id}`,
          productId: product.id,
          sessionId: id,
          quantity: 1,
          unitPrice: product.price,
          total: product.price,
          product: { name: product.name },
        });
      }
      if (paidAmount > 0) {
        payments.push({
          id: `pay-${id}`,
          sessionId: id,
          customerId: customer.id,
          userId: i % 2 === 0 ? "usr-admin" : "usr-staff",
          amount: paidAmount,
          method: "CASH",
          createdAt: iso(end),
        });
      }
    }
  }

  const activeSpecs = [
    { tableId: "tbl-1", customerId: "cus-1", minutesAgo: 47 },
    { tableId: "tbl-3", customerId: "cus-4", minutesAgo: 22 },
  ];
  for (const spec of activeSpecs) {
    const table = tables.find((t) => t.id === spec.tableId)!;
    table.status = "PLAYING";
    const start = new Date(Date.now() - spec.minutesAgo * 60_000);
    sessions.push({
      id: `ses-${sid++}`,
      customerId: spec.customerId,
      tableId: table.id,
      startTime: iso(start),
      endTime: null,
      durationMs: 0,
      hourlyRate: table.hourlyRate,
      automaticAmount: 0,
      discount: 0,
      manualAdjustment: 0,
      finalAmount: 0,
      paidAmount: 0,
      pendingAmount: 0,
      paymentStatus: "UNPAID",
      status: "ACTIVE",
      pausedAt: null,
      pausedMs: 0,
      notes: null,
    });
  }

  const expenses: Expense[] = [
    { id: "exp-1", category: "RENT", amount: 45000, note: "September rent", date: iso(shift(12, 10)), userId: "usr-admin" },
    { id: "exp-2", category: "ELECTRICITY", amount: 18600, note: "WAPDA bill", date: iso(shift(6, 16)), userId: "usr-admin" },
    { id: "exp-3", category: "TEA_DRINKS", amount: 3200, note: "Stock refill", date: iso(shift(1, 13)), userId: "usr-staff" },
    { id: "exp-4", category: "MAINTENANCE", amount: 1500, note: "Cue tips", date: iso(shift(0, 11)), userId: "usr-admin" },
  ];

  return {
    settings: {
      clubName: "Cue Masters Snooker Club",
      address: "Main Boulevard, Lahore",
      phone: "0300-1234567",
      currency: "Rs.",
      defaultHourlyRate: 600,
      taxPercent: 0,
      billingMethod: "PER_MINUTE",
      receiptFooter: "Thank you for playing at Cue Masters. Come again!",
    },
    users: [
      { id: "usr-admin", name: "Club Owner", email: "admin@snooker.club", role: "ADMIN", active: true, password: "admin123", createdAt: iso(shift(40, 9)) },
      { id: "usr-staff", name: "Ahmed Cashier", email: "staff@snooker.club", role: "STAFF", active: true, password: "staff123", createdAt: iso(shift(30, 9)) },
    ],
    customers,
    tables,
    products,
    sessions,
    sales,
    payments,
    expenses,
    logs: [
      { id: "log-1", userId: "usr-admin", details: "Club Owner signed in", createdAt: iso(shift(0, 12, 5)) },
      { id: "log-2", userId: "usr-staff", details: "Ahmed Cashier started Table 1", createdAt: iso(new Date(Date.now() - 47 * 60_000)) },
      { id: "log-3", userId: "usr-staff", details: "Ahmed Cashier started Table 3", createdAt: iso(new Date(Date.now() - 22 * 60_000)) },
    ],
  };
}

let memory: Store | null = null;
let requestUser: DemoUser | null = null;

function normalizeStore(store: Store): Store {
  for (const s of store.sessions) {
    if (typeof s.pausedMs !== "number") s.pausedMs = 0;
    if (s.pausedAt === undefined) s.pausedAt = null;
  }
  for (const table of store.tables) {
    const open = store.sessions.some((s) => s.tableId === table.id && (s.status === "ACTIVE" || s.status === "PAUSED"));
    if (!open && table.status === "PLAYING") table.status = "AVAILABLE";
    if (open && table.status !== "PLAYING") table.status = "PLAYING";
  }
  return store;
}

/** Server/Firestore: inject store for this request. Pass null to force a fresh seed. */
export function hydrateDemoStore(store: Store | null) {
  memory = store ? normalizeStore(structuredClone(store)) : seed();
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

function decorateSession(s: Session) {
  const settings = load().settings;
  const sales = sessionSales(s.id);
  if (!isOpenSession(s)) {
    return {
      ...s,
      customer: customerById(s.customerId),
      table: tableById(s.tableId),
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
    table: tableById(s.tableId),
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
  const closedToday = todaySessions.filter((s) => s.status === "CLOSED");
  const revenue =
    closedToday.reduce((s, x) => s + x.finalAmount, 0) +
    todaySessions
      .filter((s) => isOpenSession(s))
      .reduce((s, x) => s + sessionSales(x.id).reduce((a, p) => a + p.total, 0), 0);
  const expenses = store.expenses
    .filter((e) => {
      const d = new Date(e.date);
      return d >= from && d <= to;
    })
    .reduce((s, e) => s + e.amount, 0);
  const unpaid = store.sessions.filter(
    (s) => s.status === "CLOSED" && (s.paymentStatus === "UNPAID" || s.paymentStatus === "PARTIAL"),
  );
  const chartClosed = store.sessions.filter((s) => {
    if (s.status !== "CLOSED") return false;
    const t = new Date(s.endTime ?? s.startTime);
    return t >= from && t <= to;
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
  for (const s of chartClosed) {
    const key = new Date(s.endTime ?? s.startTime).toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    if (!row) continue;
    row.revenue += s.finalAmount;
    if (s.customerId) row.customers.add(s.customerId);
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

  const debts = unpaid
    .slice()
    .sort((a, b) => b.pendingAmount - a.pendingAmount)
    .slice(0, 12)
    .map((s) => ({
      id: s.id,
      pendingAmount: s.pendingAmount,
      finalAmount: s.finalAmount,
      paidAmount: s.paidAmount,
      paymentStatus: s.paymentStatus,
      endTime: s.endTime,
      customer: customerById(s.customerId),
      table: tableById(s.tableId),
    }));

  return {
    kpis: {
      totalTables: tables.length,
      available: tables.filter((t) => t.status === "AVAILABLE").length,
      playing: tableRows.filter((t) => t.status === "PLAYING").length,
      todaySessions: todaySessions.length,
      todayCustomers: new Set(todaySessions.map((s) => s.customerId).filter(Boolean)).size,
      todayRevenue: revenue,
      todayExpenses: expenses,
      todayProfit: revenue - expenses,
      active: tableRows.filter((t) => t.status === "PLAYING").length,
      unpaidCount: unpaid.length,
      unpaidAmount: unpaid.reduce((s, x) => s + x.pendingAmount, 0),
    },
    tables: tableRows,
    recent,
    debts,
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
  const revenue = sessions.reduce((s, x) => s + x.finalAmount, 0);
  const expenseTotal = expenses.reduce((s, x) => s + x.amount, 0);
  const customerSet = new Set(sessions.map((s) => s.customerId).filter(Boolean));
  const tableStats = new Map<string, { name: string; sessions: number; hours: number; revenue: number }>();
  for (const s of sessions) {
    const table = tableById(s.tableId);
    const cur = tableStats.get(s.tableId) ?? { name: table?.name ?? "Table", sessions: 0, hours: 0, revenue: 0 };
    cur.sessions += 1;
    cur.hours += s.durationMs / 3_600_000;
    cur.revenue += s.finalAmount;
    tableStats.set(s.tableId, cur);
  }
  const dayMap = new Map<string, number>();
  for (const s of sessions) {
    const key = new Date(s.endTime ?? s.startTime).toISOString().slice(0, 10);
    dayMap.set(key, (dayMap.get(key) ?? 0) + s.finalAmount);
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
  const paymentByMethodMap = new Map<string, number>();
  for (const p of paymentsInRange) {
    const method = normalizePaymentMethod(p.method);
    paymentByMethodMap.set(method, (paymentByMethodMap.get(method) ?? 0) + p.amount);
  }
  const debts = store.sessions
    .filter((s) => s.status === "CLOSED" && (s.paymentStatus === "UNPAID" || s.paymentStatus === "PARTIAL") && s.pendingAmount > 0)
    .sort((a, b) => b.pendingAmount - a.pendingAmount)
    .map((s) => ({
      id: s.id,
      pendingAmount: s.pendingAmount,
      finalAmount: s.finalAmount,
      paidAmount: s.paidAmount,
      paymentStatus: s.paymentStatus,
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
      discounts: sessions.reduce((s, x) => s + x.discount, 0),
      pending: sessions.reduce((s, x) => s + x.pendingAmount, 0),
      net: sessions.reduce((s, x) => s + x.paidAmount, 0),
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
    const table = store.tables.find((t) => t.id === tableMatch[1]);
    if (!table) return fail("Not found");
    Object.assign(table, {
      name: body.name ?? table.name,
      type: body.type ?? table.type,
      hourlyRate: body.hourlyRate != null ? Number(body.hourlyRate) : table.hourlyRate,
      status: body.status ?? table.status,
      notes: body.notes ?? table.notes,
    });
    persist();
    return ok({ table });
  }
  if (tableMatch && method === "DELETE") {
    const id = tableMatch[1];
    if (store.sessions.some((s) => s.tableId === id)) {
      return fail("This table has session history and cannot be deleted. Set it to Maintenance to hide it from play.");
    }
    store.tables = store.tables.filter((t) => t.id !== id);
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
  if (path === "/api/products" && method === "GET") return ok({ products: store.products });
  if (path === "/api/products" && method === "POST") {
    const product: Product = {
      id: nid("prd"),
      name: String(body.name || "Item"),
      price: Number(body.price || 0),
      category: String(body.category || "Drinks"),
      stock: Number(body.stock ?? 0),
    };
    store.products.push(product);
    persist();
    return ok({ product });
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
      total: unitPrice * qty,
      product: { name: product.name },
    };
    store.sales.push(sale);
    product.stock = Math.max(0, product.stock - qty);
    persist();
    return ok({ sale });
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
        // Ignore near-now values (datetime-local has no seconds) — use exact now for a live timer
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
        manualAdjustment: 0,
        finalAmount: 0,
        paidAmount: 0,
        pendingAmount: 0,
        paymentStatus: "UNPAID",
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
      const end = pause.pausedAt ?? now;
      session.endTime = iso(end);
      session.durationMs = Math.round(calc.durationMs);
      session.automaticAmount = calc.automaticAmount;
      session.discount = discount;
      session.finalAmount = finalAmount;
      session.paidAmount = paidAmount;
      session.pendingAmount = roundMoney(Math.max(0, finalAmount - paidAmount));
      session.paymentStatus = derivePaymentStatus(finalAmount, paidAmount, discount);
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
      log(`${user.name} closed ${table?.name ?? "table"}`);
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
      const calc = calculateBill(start, end, table.hourlyRate, store.settings.billingMethod);
      const discount = roundMoney(Number(body.discount || 0));
      const snookerFinal = applyAdjustments(calc.automaticAmount, discount, 0);
      const finalAmount = snookerFinal;
      const paidAmount = roundMoney(Number(body.paidAmount ?? finalAmount));
      const payMethod = normalizePaymentMethod(body.paymentMethod);
      const session: Session = {
        id: nid("ses"),
        customerId,
        tableId: table.id,
        startTime: iso(start),
        endTime: iso(end),
        durationMs: Math.round(calc.durationMs),
        hourlyRate: table.hourlyRate,
        automaticAmount: calc.automaticAmount,
        discount,
        manualAdjustment: 0,
        finalAmount,
        paidAmount,
        pendingAmount: roundMoney(Math.max(0, finalAmount - paidAmount)),
        paymentStatus: derivePaymentStatus(finalAmount, paidAmount, discount),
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
        .map((p) => ({
          ...p,
          customer: customerById(p.customerId),
          session: p.sessionId
            ? { table: { name: tableById(store.sessions.find((s) => s.id === p.sessionId)?.tableId ?? "")?.name ?? "Table" } }
            : null,
          user: { name: userById(p.userId)?.name ?? "Staff" },
        })),
      pending: store.sessions
        .filter((s) => s.status === "CLOSED" && (s.paymentStatus === "UNPAID" || s.paymentStatus === "PARTIAL"))
        .sort((a, b) => +new Date(b.endTime ?? b.startTime) - +new Date(a.endTime ?? a.startTime))
        .map((s) => ({
          ...s,
          customer: customerById(s.customerId),
          table: tableById(s.tableId),
        })),
    });
  }
  if (path === "/api/payments" && method === "POST") {
    const session = store.sessions.find((s) => s.id === body.sessionId);
    if (!session) return fail("Session not found");
    const amount = roundMoney(Number(body.amount));
    session.paidAmount += amount;
    session.pendingAmount = roundMoney(Math.max(0, session.finalAmount - session.paidAmount));
    session.paymentStatus = derivePaymentStatus(session.finalAmount, session.paidAmount, session.discount);
    store.payments.unshift({
      id: nid("pay"),
      sessionId: session.id,
      customerId: session.customerId,
      userId: user.id,
      amount,
      method: normalizePaymentMethod(body.method || body.paymentMethod),
      createdAt: iso(new Date()),
    });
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
