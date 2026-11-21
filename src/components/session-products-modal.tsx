"use client";

import { useEffect, useState } from "react";
import { FormDialog } from "@/components/form-dialog";
import { LoadingButton } from "@/components/loading-button";
import { useToast } from "@/components/toast";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/client-api";
import { money } from "@/lib/format";

type Product = { id: string; name: string; price: number; category: string; stock: number };
type SaleLine = { id?: string; total: number; quantity?: number; product?: { name: string } | null };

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
  const [addingId, setAddingId] = useState<string | null>(null);
  const [manualName, setManualName] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function refresh() {
    if (!sessionId) return;
    const [prod, sess] = await Promise.all([
      api<{ products: Product[] }>("/api/products"),
      api<{ sessions: Array<{ id: string; sales?: SaleLine[] }> }>("/api/sessions?status=ACTIVE"),
    ]);
    setProducts(prod.products.filter((p) => p.category !== "Manual"));
    const live = sess.sessions.find((s) => s.id === sessionId);
    setSales(live?.sales ?? []);
  }

  useEffect(() => {
    if (!open || !sessionId) return;
    setManualName("");
    setManualPrice("");
    refresh();
  }, [open, sessionId]);

  const extras = sales.reduce((s, line) => s + Number(line.total || 0), 0);

  async function addProduct(product: Product) {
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
    setRemovingId(saleId);
    try {
      await api("/api/products/sell", {
        method: "DELETE",
        body: JSON.stringify({ saleId }),
      });
      toast(t.common.deleted);
      await refresh();
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : t.common.failed);
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <FormDialog
      open={open}
      title={`${t.session.products} · ${tableName}`}
      onClose={onClose}
      footer={
        <LoadingButton className="btn-ghost" onClick={onClose}>{t.common.close}</LoadingButton>
      }
    >
      <p className="text-sm -mt-1" style={{ color: "var(--muted)" }}>
        {customerName || t.session.walkIn} · {t.session.products}: {money(extras, currency)}
      </p>

      <div className="flex flex-wrap gap-2">
        {products.map((p) => (
          <LoadingButton
            key={p.id}
            className="btn-felt"
            loading={addingId === p.id}
            disabled={!!addingId || manualBusy}
            onClick={() => addProduct(p)}
          >
            {p.name} · {money(p.price, currency)}
          </LoadingButton>
        ))}
      </div>

      <div className="kpi grid gap-2 !p-3">
        <div className="text-sm font-medium">{t.session.addManual}</div>
        <div className="grid sm:grid-cols-[1fr_7rem_auto] gap-2">
          <input
            className="input"
            placeholder={t.session.itemName}
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
          />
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

      {sales.length > 0 ? (
        <div className="table-wrap">
          <table className="data text-sm">
            <thead>
              <tr>
                <th>{t.session.itemName}</th>
                <th>{t.session.qty}</th>
                <th>{t.session.itemPrice}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sales.map((line, i) => (
                <tr key={line.id ?? `${line.product?.name}-${i}`}>
                  <td>{line.product?.name ?? "Item"}</td>
                  <td>{line.quantity ?? 1}</td>
                  <td>{money(line.total, currency)}</td>
                  <td>
                    {line.id ? (
                      <LoadingButton
                        className="btn-ghost !min-h-8 !px-2 text-xs"
                        loading={removingId === line.id}
                        onClick={() => removeSale(line.id)}
                      >
                        {t.session.removeItem}
                      </LoadingButton>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </FormDialog>
  );
}
