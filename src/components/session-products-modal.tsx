"use client";

import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { LoadingButton } from "@/components/loading-button";
import { Shimmer } from "@/components/shimmer";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";

type Product = { id: string; name: string; price: number; category: string; stock: number };
type SaleLine = {
  id?: string;
  total: number;
  quantity?: number;
  productId?: string;
  product?: { name: string } | null;
  unitPrice?: number;
};

type TabLine = {
  key: string;
  name: string;
  productId?: string;
  quantity: number;
  unitPrice: number;
  total: number;
  saleIds: string[];
};

export function SessionProductsModal({
  open,
  sessionId,
  tableName,
  customerName,
  currency,
  onClose,
  onDone,
}: {
  open: boolean;
  sessionId: string;
  tableName: string;
  customerName?: string | null;
  currency: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<SaleLine[]>([]);
  const [category, setCategory] = useState("ALL");
  const [addingId, setAddingId] = useState<string | null>(null);
  const [manualName, setManualName] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function refresh() {
    if (!sessionId) return;
    setLoading(true);
    try {
      const [prod, sess] = await Promise.all([
        api<{ products: Product[] }>("/api/products"),
        api<{ sessions: Array<{ id: string; sales?: SaleLine[] }> }>("/api/sessions?status=ACTIVE"),
      ]);
      setProducts(prod.products.filter((p) => p.category !== "Manual"));
      const live = sess.sessions.find((s) => s.id === sessionId);
      setSales(live?.sales ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open || !sessionId) return;
    setManualName("");
    setManualPrice("");
    setCategory("ALL");
    setProducts([]);
    setSales([]);
    refresh();
  }, [open, sessionId]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return ["ALL", ...[...set].sort()];
  }, [products]);

  const visibleProducts = useMemo(() => {
    if (category === "ALL") return products;
    return products.filter((p) => p.category === category);
  }, [products, category]);

  const tabLines = useMemo(() => {
    const map = new Map<string, TabLine>();
    for (const line of sales) {
      const name = line.product?.name ?? "Item";
      const key = line.productId || name;
      const qty = Math.max(1, Number(line.quantity || 1));
      const total = Number(line.total || 0);
      const unit = line.unitPrice ?? (qty > 0 ? total / qty : total);
      const existing = map.get(key);
      if (existing) {
        existing.quantity += qty;
        existing.total += total;
        if (line.id) existing.saleIds.push(line.id);
      } else {
        map.set(key, {
          key,
          name,
          productId: line.productId,
          quantity: qty,
          unitPrice: unit,
          total,
          saleIds: line.id ? [line.id] : [],
        });
      }
    }
    return [...map.values()];
  }, [sales]);

  const extras = tabLines.reduce((s, line) => s + line.total, 0);
  const qtyOnProduct = (productId: string) =>
    tabLines.find((l) => l.productId === productId || l.key === productId)?.quantity ?? 0;

  async function addProduct(product: Product) {
    if (product.stock <= 0) return;
    setAddingId(product.id);
    try {
      await api("/api/products/sell", {
        method: "POST",
        body: JSON.stringify({ productId: product.id, sessionId, quantity: 1 }),
      });
      toast(t.session.itemAdded.replace("{name}", product.name));
      await refresh();
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setAddingId(null);
    }
  }

  async function addManual() {
    const name = manualName.trim();
    const price = Number(manualPrice);
    if (!name || !Number.isFinite(price) || price < 0) return;
    setManualBusy(true);
    try {
      await api("/api/products/sell", {
        method: "POST",
        body: JSON.stringify({ sessionId, quantity: 1, manualName: name, manualPrice: price }),
      });
      toast(t.session.itemAdded.replace("{name}", name));
      setManualName("");
      setManualPrice("");
      await refresh();
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setManualBusy(false);
    }
  }

  async function removeSale(saleId?: string) {
    if (!saleId) return;
    await api("/api/products/sell", {
      method: "DELETE",
      body: JSON.stringify({ saleId }),
    });
  }

  async function bumpTab(line: TabLine, delta: 1 | -1) {
    setBusyKey(line.key);
    try {
      if (delta > 0) {
        if (line.productId) {
          await api("/api/products/sell", {
            method: "POST",
            body: JSON.stringify({ productId: line.productId, sessionId, quantity: 1 }),
          });
        } else {
          await api("/api/products/sell", {
            method: "POST",
            body: JSON.stringify({
              sessionId,
              quantity: 1,
              manualName: line.name,
              manualPrice: line.unitPrice,
            }),
          });
        }
      } else {
        const saleId = line.saleIds[line.saleIds.length - 1];
        if (!saleId) return;
        await removeSale(saleId);
      }
      await refresh();
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyKey(null);
    }
  }

  async function clearTab(line: TabLine) {
    setBusyKey(line.key);
    try {
      for (const saleId of line.saleIds) {
        await removeSale(saleId);
      }
      toast(t.common.deleted);
      await refresh();
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setBusyKey(null);
    }
  }

  if (!open) return null;

  return (
    <div className="products-drawer-root" role="dialog" aria-modal="true" aria-label={t.session.products}>
      <button type="button" className="products-drawer-backdrop" aria-label={t.common.close} onClick={onClose} />
      <aside className="products-drawer">
        <header className="products-drawer__head">
          <div>
            <h2 className="products-drawer__title">
              {t.session.products} — {tableName}
            </h2>
            <p className="products-drawer__sub">
              {customerName || t.session.walkIn}
            </p>
          </div>
          <button type="button" className="products-drawer__close" onClick={onClose} aria-label={t.common.close}>
            <X size={20} />
          </button>
        </header>

        <div className="products-drawer__filters">
          {loading && products.length === 0 ? (
            <>
              {Array.from({ length: 4 }).map((_, i) => (
                <Shimmer key={i} className="h-9 w-20 shrink-0 rounded-full" />
              ))}
            </>
          ) : (
            categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`products-chip${category === cat ? " products-chip--active" : ""}`}
                onClick={() => setCategory(cat)}
              >
                {cat === "ALL" ? t.session.allItems : cat}
              </button>
            ))
          )}
        </div>

        <div className="products-drawer__scroll">
          <div className="products-grid" aria-busy={loading && products.length === 0}>
            {loading && products.length === 0
              ? Array.from({ length: 9 }).map((_, i) => (
                  <div key={i} className="product-tile product-tile--shimmer" aria-hidden>
                    <Shimmer className="h-3.5 w-[72%] rounded" />
                    <Shimmer className="mt-3 h-3 w-14 rounded" />
                  </div>
                ))
              : visibleProducts.map((p) => {
                  const qty = qtyOnProduct(p.id);
                  const out = p.stock <= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`product-tile${out ? " product-tile--out" : ""}${qty > 0 ? " product-tile--picked" : ""}`}
                      disabled={out || !!addingId || manualBusy}
                      onClick={() => addProduct(p)}
                    >
                      {qty > 0 ? <span className="product-tile__badge">{qty}</span> : null}
                      <span className="product-tile__name">{p.name}</span>
                      {out ? (
                        <span className="product-tile__out">{t.session.outOfStock}</span>
                      ) : (
                        <span className="product-tile__price">{money(p.price, currency)}</span>
                      )}
                    </button>
                  );
                })}
          </div>

          <div className="products-manual">
            <div className="text-sm font-semibold mb-2">{t.session.addManual}</div>
            <div className="grid gap-2">
              <input
                className="input"
                placeholder={t.session.itemName}
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
              />
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <input
                  className="input"
                  type="text"
                  inputMode="decimal"
                  placeholder={t.session.itemPrice}
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                />
                <LoadingButton
                  className="btn-gold"
                  loading={manualBusy}
                  disabled={!manualName.trim() || manualPrice === "" || !!addingId}
                  onClick={addManual}
                >
                  {t.session.addItem}
                </LoadingButton>
              </div>
            </div>
          </div>
        </div>

        <footer className="products-drawer__tab">
          <div className="products-drawer__tab-title">{t.session.onTab}</div>
          {tabLines.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--muted)" }}>{t.common.noData}</p>
          ) : (
            <ul className="products-tab-list">
              {tabLines.map((line) => (
                <li key={line.key} className="products-tab-row">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{line.name}</div>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      {line.quantity} × {money(line.unitPrice, currency)} = {money(line.total, currency)}
                    </div>
                  </div>
                  <div className="products-tab-controls">
                    <button
                      type="button"
                      className="products-qty-btn"
                      disabled={busyKey === line.key}
                      onClick={() => bumpTab(line, -1)}
                      aria-label="Decrease"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="products-qty-value">{line.quantity}</span>
                    <button
                      type="button"
                      className="products-qty-btn"
                      disabled={busyKey === line.key}
                      onClick={() => bumpTab(line, 1)}
                      aria-label="Increase"
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      type="button"
                      className="products-qty-btn products-qty-btn--danger"
                      disabled={busyKey === line.key}
                      onClick={() => clearTab(line)}
                      aria-label={t.session.removeItem}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="products-drawer__footer">
            <div>
              <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                {t.session.subtotal}
              </div>
              <div className="text-xl font-bold text-[#d4af37]">{money(extras, currency)}</div>
            </div>
            <LoadingButton className="btn-gold" onClick={onClose}>
              {t.common.done}
            </LoadingButton>
          </div>
        </footer>
      </aside>
    </div>
  );
}
