"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { FormDialog } from "@/components/form-dialog";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { NumberField } from "@/components/number-field";
import { SelectField } from "@/components/select-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";
import { PageShimmer } from "@/components/shimmer";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";

type Product = {
  id: string;
  name: string;
  price: number;
  costPrice: number;
  category: string;
  stock: number;
};
type Summary = {
  stockUnits: number;
  stockCostValue: number;
  stockSaleValue: number;
  soldUnits: number;
  soldRevenue: number;
  soldCost: number;
  profit: number;
};

const emptyForm = { name: "", price: 100, costPrice: 0, category: "Drinks", stock: 20 };

export default function ProductsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [products, setProducts] = useState<Product[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [open, setOpen] = useState(false);
  const [editFor, setEditFor] = useState<Product | null>(null);
  const [sellFor, setSellFor] = useState<Product | null>(null);
  const [sellQty, setSellQty] = useState(1);
  const [sellPrice, setSellPrice] = useState(0);
  const [sellMethod, setSellMethod] = useState<PaymentMethod>("CASH");
  const [saving, setSaving] = useState(false);
  const [selling, setSelling] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api<{ products: Product[]; summary: Summary }>("/api/products");
      setProducts(d.products);
      setSummary(d.summary);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  function openAdd() {
    setEditFor(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(p: Product) {
    setEditFor(p);
    setForm({
      name: p.name,
      price: p.price,
      costPrice: p.costPrice || 0,
      category: p.category,
      stock: p.stock,
    });
    setOpen(true);
  }

  function openSell(p: Product) {
    setSellFor(p);
    setSellQty(1);
    setSellPrice(p.price);
    setSellMethod("CASH");
  }

  async function saveProduct() {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      if (editFor) {
        await api(`/api/products/${editFor.id}`, { method: "PATCH", body: JSON.stringify(form) });
        toast(t.common.updated);
      } else {
        await api("/api/products", { method: "POST", body: JSON.stringify(form) });
        toast(t.common.saved);
      }
      setForm(emptyForm);
      setEditFor(null);
      setOpen(false);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSaving(false);
    }
  }

  async function confirmSell() {
    if (!sellFor) return;
    const qty = Math.max(1, sellQty);
    const unitPrice = Math.max(0, sellPrice);
    setSelling(true);
    try {
      await api("/api/products/sell", {
        method: "POST",
        body: JSON.stringify({
          productId: sellFor.id,
          quantity: qty,
          unitPrice,
          method: sellMethod,
        }),
      });
      toast(`${t.products.sold}: ${sellFor.name} · ${money(unitPrice * qty)}`);
      setSellFor(null);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setSelling(false);
    }
  }

  function methodLabel(method: string) {
    const key = method.toUpperCase() as PaymentMethod;
    const map: Record<PaymentMethod, string> = {
      CASH: t.payment.cash,
      EASYPAISA: t.payment.easypaisa,
      JAZZCASH: t.payment.jazzcash,
      CARD: t.payment.card,
      BANK: t.payment.bank,
      OTHER: t.payment.other,
    };
    return map[key] ?? method;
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
          <LoadingButton className="btn-gold" onClick={openAdd}>{t.products.add}</LoadingButton>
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
              <LoadingButton className="btn-felt w-full" onClick={() => openSell(p)}>
                {t.products.sell}
              </LoadingButton>
              {isAdmin ? (
                <>
                  <LoadingButton className="btn-ghost w-full" onClick={() => openEdit(p)}>
                    {t.common.edit}
                  </LoadingButton>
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
                </>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <FormDialog
        open={open}
        title={editFor ? t.common.edit : t.products.add}
        onClose={() => {
          setOpen(false);
          setEditFor(null);
        }}
        footer={
          <>
            <LoadingButton
              className="btn-ghost"
              onClick={() => {
                setOpen(false);
                setEditFor(null);
              }}
            >
              {t.session.cancel}
            </LoadingButton>
            <LoadingButton className="btn-gold" loading={saving} onClick={saveProduct}>
              {t.common.save}
            </LoadingButton>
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

      <FormDialog
        open={!!sellFor}
        title={t.products.sellTitle}
        onClose={() => setSellFor(null)}
        footer={
          <>
            <LoadingButton className="btn-ghost" onClick={() => setSellFor(null)}>
              {t.session.cancel}
            </LoadingButton>
            <LoadingButton className="btn-gold" loading={selling} onClick={confirmSell}>
              {t.products.confirmSell}
            </LoadingButton>
          </>
        }
      >
        {sellFor ? (
          <>
            <p className="text-sm" style={{ color: "var(--muted)" }}>{t.products.sellHint}</p>
            <div className="font-bold text-lg">{sellFor.name}</div>
            <label className="grid gap-1 text-sm">{t.products.salePrice}
              <NumberField
                min={0}
                value={sellPrice}
                onChange={(n) => setSellPrice(Math.max(0, n))}
              />
            </label>
            <label className="grid gap-1 text-sm">{t.products.qty}
              <NumberField
                min={1}
                value={sellQty}
                onChange={(n) => setSellQty(Math.max(1, Math.floor(n) || 1))}
              />
            </label>
            <div className="text-sm" style={{ color: "var(--muted)" }}>
              {t.expense.amount}:{" "}
              <span className="text-[#d4af37] font-bold text-lg">
                {money(Math.max(0, sellPrice) * Math.max(1, sellQty))}
              </span>
            </div>
            <label className="grid gap-1 text-sm">{t.payment.method}
              <SelectField
                value={sellMethod}
                onChange={(e) => setSellMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{methodLabel(m)}</option>
                ))}
              </SelectField>
            </label>
          </>
        ) : null}
      </FormDialog>
    </AppShell>
  );
}
