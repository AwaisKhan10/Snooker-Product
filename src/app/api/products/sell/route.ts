import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const body = await req.json();
  const product = await db.product.findUnique({ where: { id: body.productId } });
  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  const qty = Number(body.quantity || 1);
  const sale = await db.productSale.create({
    data: {
      productId: product.id,
      sessionId: body.sessionId || null,
      customerId: body.customerId || null,
      userId: user!.id,
      quantity: qty,
      unitPrice: product.price,
      total: product.price * qty,
    },
  });
  await db.product.update({
    where: { id: product.id },
    data: { stock: { decrement: qty } },
  });
  return NextResponse.json({ sale });
}
