"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { SelectField } from "@/components/select-field";
import { NumberField } from "@/components/number-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";

type Product = {
  id: string;
  name: string;
  price: number;
  costPrice: number;
  category: string;
  stock: number;
};
type Session = { id: string; table: { name: string }; customer?: { name: string } | null; status: string };
type Summary = {
  stockUnits: number;
  stockCostValue: number;
  stockSaleValue: number;
  soldUnits: number;
  soldRevenue: number;
  soldCost: number;
  profit: number;
};

export default function ProductsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [products, setProducts] = useState<Product[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [form, setForm] = useState({ name: "", price: 100, costPrice: 0, category: "Drinks", stock: 20 });
  const [sessionId, setSessionId] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sellingId, setSellingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ products: Product[]; summary: Summary }>("/api/products");
      setProducts(d.products);
      setSummary(d.summary);
      setSessions((await api<{ sessions: Session[] }>("/api/sessions?status=ACTIVE")).sessions);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function addProduct() {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await api("/api/products", { method: "POST", body: JSON.stringify(form) });
      toast(t.common.saved);
      setForm({ name: "", price: 100, costPrice: 0, category: "Drinks", stock: 20 });
      setOpen(false);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSaving(false);
    }
  }

  if (loading && products.length === 0) {
    return (
      <AppShell>
        <PageShimmer variant="kpis" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl">{t.products.title}</h1>
        {isAdmin ? (
          <LoadingButton className="btn-gold" onClick={() => setOpen(true)}>{t.products.add}</LoadingButton>
        ) : null}
      </div>

      {summary ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <div className="kpi">
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.products.stockValueCost}</div>
            <div className="text-xl font-bold mt-1">{money(summary.stockCostValue)}</div>
            <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>{summary.stockUnits} {t.products.units}</div>
          </div>
          <div className="kpi">
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.products.stockValueSale}</div>
            <div className="text-xl font-bold mt-1">{money(summary.stockSaleValue)}</div>
          </div>
          <div className="kpi">
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.products.customerSales}</div>
            <div className="text-xl font-bold mt-1">{money(summary.soldRevenue)}</div>
            <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>{summary.soldUnits} {t.products.unitsSold}</div>
          </div>
          <div className="kpi">
            <div className="text-xs uppercase" style={{ color: "var(--muted)" }}>{t.products.productProfit}</div>
            <div className="text-xl font-bold mt-1 text-[#d4af37]">{money(summary.profit)}</div>
            <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
              {t.products.soldCost}: {money(summary.soldCost)}
            </div>
          </div>
        </div>
      ) : null}

      <label className="grid gap-1 text-sm mb-4 max-w-sm">
        {t.nav.activeSessions}
        <SelectField value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
          <option value="">—</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>{s.table.name} · {s.customer?.name ?? "Walk-in"}</option>
          ))}
        </SelectField>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {products.map((p) => (
          <div key={p.id} className="kpi">
            <div className="font-bold">{p.name}</div>
            <div className="text-sm" style={{ color: "var(--muted)" }}>{p.category} · {t.products.stock}: {p.stock}</div>
            <div className="text-xl text-[#d4af37] mt-2">{money(p.price)}</div>
            <div className="text-xs mb-2" style={{ color: "var(--muted)" }}>
              {t.products.costPrice}: {money(p.costPrice || 0)}
            </div>
            <div className="flex flex-col gap-2">
              <LoadingButton
                className="btn-felt w-full"
                disabled={!sessionId}
                loading={sellingId === p.id}
                onClick={async () => {
                  setSellingId(p.id);
                  try {
                    await api("/api/products/sell", { method: "POST", body: JSON.stringify({ productId: p.id, sessionId, quantity: 1 }) });
                    toast(t.common.saved);
                    load();
                  } catch (e) {
                    toast(e instanceof Error ? e.message : t.common.failed);
                  } finally {
                    setSellingId(null);
                  }
                }}
              >
                {t.products.sell}
              </LoadingButton>
              {isAdmin ? (
                <LoadingButton
                  className="btn-danger w-full"
                  loading={deletingId === p.id}
                  onClick={async () => {
                    if (!confirm(t.common.confirmDelete)) return;
                    setDeletingId(p.id);
                    try {
                      await api(`/api/products/${p.id}`, { method: "DELETE" });
                      toast(t.common.deleted);
                      load();
                    } catch (e) {
                      toast(e instanceof Error ? e.message : t.common.failed);
                    } finally {
                      setDeletingId(null);
                    }
                  }}
                >
                  {t.common.delete}
                </LoadingButton>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <FormDialog
        open={open}
        title={t.products.add}
        onClose={() => setOpen(false)}
        footer={
          <>
            <LoadingButton className="btn-ghost" onClick={() => setOpen(false)}>{t.session.cancel}</LoadingButton>
            <LoadingButton className="btn-gold" loading={saving} onClick={addProduct}>{t.common.save}</LoadingButton>
          </>
        }
      >
        <label className="grid gap-1 text-sm">{t.products.name}
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.products.costPrice}
          <NumberField min={0} value={form.costPrice} onChange={(n) => setForm({ ...form, costPrice: Math.max(0, n) })} />
        </label>
        <label className="grid gap-1 text-sm">{t.products.salePrice}
          <NumberField min={0} value={form.price} onChange={(n) => setForm({ ...form, price: Math.max(0, n) })} />
        </label>
        <label className="grid gap-1 text-sm">{t.products.category}
          <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">{t.products.stock}
          <NumberField value={form.stock} onChange={(n) => setForm({ ...form, stock: Math.max(0, n) })} />
        </label>
      </FormDialog>
    </AppShell>
  );
}
