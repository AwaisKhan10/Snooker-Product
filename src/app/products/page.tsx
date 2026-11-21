"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell";
import { useI18n } from "@/i18n/provider";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";
import { SelectField } from "@/components/select-field";
import { useToast } from "@/components/toast";
import { LoadingButton } from "@/components/loading-button";

type Product = { id: string; name: string; price: number; category: string; stock: number };
type Session = { id: string; table: { name: string }; customer?: { name: string } | null; status: string };

export default function ProductsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { isAdmin } = useMe();
  const [products, setProducts] = useState<Product[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [form, setForm] = useState({ name: "", price: 100, category: "Drinks", stock: 20 });
  const [sessionId, setSessionId] = useState("");
  const [saving, setSaving] = useState(false);
  const [sellingId, setSellingId] = useState<string | null>(null);

  async function load() {
    setProducts((await api<{ products: Product[] }>("/api/products")).products);
    setSessions((await api<{ sessions: Session[] }>("/api/sessions?status=ACTIVE")).sessions);
  }
  useEffect(() => { load(); }, []);

  return (
    <AppShell>
      <h1 className="font-[family-name:var(--font-display)] text-3xl mb-5">{t.products.title}</h1>
      {isAdmin && (
        <div className="kpi grid md:grid-cols-5 gap-3 mb-5">
          <input className="input" placeholder={t.products.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className="input" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
          <input className="input" placeholder={t.products.category} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <input className="input" type="number" value={form.stock} onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })} />
          <LoadingButton className="btn-gold" loading={saving} onClick={async () => {
            setSaving(true);
            try {
              await api("/api/products", { method: "POST", body: JSON.stringify(form) });
              toast(t.common.added);
              load();
            } catch (e) {
              toast(e instanceof Error ? e.message : t.common.failed);
            } finally {
              setSaving(false);
            }
          }}>{t.products.add}</LoadingButton>
        </div>
      )}
      <label className="grid gap-1 text-sm mb-4 max-w-sm">
        {t.nav.activeSessions}
        <SelectField value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
          <option value="">—</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>{s.table.name} · {s.customer?.name ?? "Walk-in"}</option>
          ))}
        </SelectField>
      </label>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {products.map((p) => (
          <div key={p.id} className="kpi">
            <div className="font-bold">{p.name}</div>
            <div className="text-sm" style={{ color: "var(--muted)" }}>{p.category} · {t.products.stock}: {p.stock}</div>
            <div className="text-xl text-[#d4af37] my-2">{money(p.price)}</div>
            <LoadingButton
              className="btn-felt"
              disabled={!sessionId}
              loading={sellingId === p.id}
              onClick={async () => {
                setSellingId(p.id);
                try {
                  await api("/api/products/sell", { method: "POST", body: JSON.stringify({ productId: p.id, sessionId, quantity: 1 }) });
                  toast(t.common.added);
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
          </div>
        ))}
      </div>
    </AppShell>
  );
}
