import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/api";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  const products = await db.product.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({ products });
}

export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const body = await req.json();
  const product = await db.product.create({
    data: {
      name: body.name,
      price: Number(body.price),
      category: body.category || "Drinks",
      stock: Number(body.stock ?? 0),
    },
  });
  return NextResponse.json({ product });
}
