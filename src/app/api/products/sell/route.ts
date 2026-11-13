import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const body = await req.json();
  const qty = Math.max(1, Number(body.quantity || 1));

  let product =
    body.productId
      ? await db.product.findUnique({ where: { id: body.productId } })
      : null;

  const manualName = String(body.manualName || "").trim();
  const manualPrice = Number(body.manualPrice);

  if (!product && manualName && Number.isFinite(manualPrice) && manualPrice >= 0) {
    product = await db.product.findFirst({
      where: { name: manualName, category: "Manual" },
    });
    if (!product) {
      product = await db.product.create({
        data: {
          name: manualName,
          price: manualPrice,
          category: "Manual",
          stock: 9999,
        },
      });
    } else if (product.price !== manualPrice) {
      product = await db.product.update({
        where: { id: product.id },
        data: { price: manualPrice },
      });
    }
  }

  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

  const unitPrice = Number.isFinite(manualPrice) && manualName ? manualPrice : product.price;
  const sale = await db.productSale.create({
    data: {
      productId: product.id,
      sessionId: body.sessionId || null,
      customerId: body.customerId || null,
      userId: user!.id,
      quantity: qty,
      unitPrice,
      total: unitPrice * qty,
    },
  });
  await db.product.update({
    where: { id: product.id },
    data: { stock: { decrement: qty } },
  });
  return NextResponse.json({ sale });
}
