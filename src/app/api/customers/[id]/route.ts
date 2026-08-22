import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireUser();
  if (error) return error;
  const { id } = await ctx.params;
  const body = await req.json();
  const customer = await db.customer.update({
    where: { id },
    data: {
      name: body.name,
      phone: body.phone,
      notes: body.notes,
    },
  });
  return NextResponse.json({ customer });
}
