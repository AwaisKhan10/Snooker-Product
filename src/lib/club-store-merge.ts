import type { snapshotDemoStore } from "@/lib/demo-store";

export type ClubStore = ReturnType<typeof snapshotDemoStore>;

type Row = { id: string } & Record<string, unknown>;

function byId<T extends Row>(rows: T[] | undefined): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows ?? []) {
    if (row?.id) map.set(String(row.id), row);
  }
  return map;
}

/** Local wins on same id; union keeps every id from either side. */
function mergeRows<T extends Row>(remote: T[] | undefined, local: T[] | undefined): T[] {
  const map = byId(remote);
  for (const row of local ?? []) {
    if (!row?.id) continue;
    map.set(String(row.id), row);
  }
  return [...map.values()];
}

type SessionRow = Row & {
  status?: string;
  paidAmount?: number;
  pendingAmount?: number;
  finalAmount?: number;
  endTime?: string | null;
  startTime?: string;
};

/** Prefer the more complete session (closed / paid / ended) so stale offline ACTIVE cannot reopen bills. */
function pickSession(a: SessionRow, b: SessionRow): SessionRow {
  const score = (s: SessionRow) => {
    let n = 0;
    if (s.status === "CLOSED") n += 100;
    if (s.status === "PAUSED") n += 40;
    if (s.status === "ACTIVE") n += 10;
    if (s.endTime) n += 30;
    n += Number(s.paidAmount || 0);
    n += Number(s.finalAmount || 0) * 0.01;
    n += new Date(s.endTime || s.startTime || 0).getTime() / 1e15;
    return n;
  };
  return score(a) >= score(b) ? a : b;
}

function mergeSessions(
  remote: SessionRow[] | undefined,
  local: SessionRow[] | undefined,
): SessionRow[] {
  const map = byId(remote ?? []);
  for (const row of local ?? []) {
    if (!row?.id) continue;
    const id = String(row.id);
    const prev = map.get(id);
    map.set(id, prev ? pickSession(prev, row) : row);
  }
  return [...map.values()];
}

type TableRow = Row & { status?: string; sortOrder?: number };

/** Floor status: PLAYING/PAUSED from either side wins over AVAILABLE. */
function pickTable(a: TableRow, b: TableRow): TableRow {
  const rank = (s?: string) =>
    s === "PLAYING" || s === "PAUSED" ? 2 : s === "MAINTENANCE" ? 1 : 0;
  const base = rank(a.status) >= rank(b.status) ? { ...b, ...a } : { ...a, ...b };
  // Keep higher-ranked live status
  if (rank(a.status) !== rank(b.status)) {
    base.status = rank(a.status) > rank(b.status) ? a.status : b.status;
  }
  return base;
}

function mergeTables(remote: TableRow[] | undefined, local: TableRow[] | undefined): TableRow[] {
  const map = byId(remote ?? []);
  for (const row of local ?? []) {
    if (!row?.id) continue;
    const id = String(row.id);
    const prev = map.get(id);
    map.set(id, prev ? pickTable(prev, row) : row);
  }
  return [...map.values()];
}

function deletedPaymentIds(store: ClubStore): Set<string> {
  const ids = new Set<string>();
  for (const rec of store.deletedHistory ?? []) {
    if (rec.restoredAt) continue;
    const pays = (rec.payload?.payments as Array<{ id?: string }> | undefined) ?? [];
    for (const p of pays) if (p?.id) ids.add(p.id);
    if (rec.kind === "PAYMENT_UNDO") {
      const payment = rec.payload?.payment as { id?: string } | undefined;
      if (payment?.id) ids.add(payment.id);
    }
  }
  return ids;
}

function deletedSessionIds(store: ClubStore): Set<string> {
  const ids = new Set<string>();
  for (const rec of store.deletedHistory ?? []) {
    if (rec.restoredAt) continue;
    const session = rec.payload?.session as { id?: string } | undefined;
    if (session?.id) ids.add(session.id);
    const pays = (rec.payload?.payments as Array<{ sessionId?: string }> | undefined) ?? [];
    for (const p of pays) if (p?.sessionId) ids.add(p.sessionId);
  }
  return ids;
}

export function historyWeight(store: ClubStore) {
  return (
    (store.payments?.length ?? 0) +
    (store.sessions?.length ?? 0) +
    (store.products?.length ?? 0) +
    (store.customers?.length ?? 0) +
    (store.sales?.length ?? 0) +
    (store.expenses?.length ?? 0)
  );
}

/**
 * Safe merge for offline ↔ Firestore sync.
 * Never drops remote history just because a thin local cache pushed.
 */
export function mergeClubStores(remote: ClubStore, local: ClubStore): ClubStore {
  const deletedHistory = mergeRows(remote.deletedHistory, local.deletedHistory);
  const draft: ClubStore = {
    ...remote,
    settings: { ...remote.settings, ...local.settings },
    users: mergeRows(remote.users, local.users),
    customers: mergeRows(remote.customers, local.customers),
    tables: mergeTables(remote.tables, local.tables) as ClubStore["tables"],
    products: mergeRows(remote.products, local.products),
    sessions: mergeSessions(remote.sessions, local.sessions) as ClubStore["sessions"],
    sales: mergeRows(remote.sales, local.sales),
    payments: mergeRows(remote.payments, local.payments),
    expenses: mergeRows(remote.expenses, local.expenses),
    logs: mergeRows(remote.logs, local.logs)
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
      .slice(0, 800),
    deletedHistory: deletedHistory
      .sort((a, b) => +new Date(b.deletedAt) - +new Date(a.deletedAt))
      .slice(0, 500),
    membershipPlans: mergeRows(remote.membershipPlans, local.membershipPlans),
    checkIns: mergeRows(remote.checkIns, local.checkIns)
      .sort((a, b) => +new Date(b.at) - +new Date(a.at))
      .slice(0, 3000),
  };

  const dropPay = deletedPaymentIds(draft);
  const dropSes = deletedSessionIds(draft);
  if (dropPay.size) {
    draft.payments = draft.payments.filter((p) => !dropPay.has(p.id));
  }
  if (dropSes.size) {
    draft.sessions = draft.sessions.filter((s) => !dropSes.has(s.id));
    draft.sales = draft.sales.filter((s) => !s.sessionId || !dropSes.has(s.sessionId));
    draft.payments = draft.payments.filter((p) => !p.sessionId || !dropSes.has(p.sessionId));
  }

  return draft;
}

/** True when incoming looks like a wipe vs current Firebase. */
export function looksLikeStoreWipe(remote: ClubStore, incoming: ClubStore): boolean {
  const remoteWeight = historyWeight(remote);
  const localWeight = historyWeight(incoming);
  if (remoteWeight < 5) return false;
  // Any big shrink is treated as dangerous in production
  return localWeight < Math.max(2, Math.floor(remoteWeight * 0.5));
}
