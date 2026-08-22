import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/api";
import { getSettings } from "@/server/club";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  const settings = await getSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const forbidden = requireAdmin(user!);
  if (forbidden) return forbidden;
  const body = await req.json();
  const settings = await db.setting.update({
    where: { id: "club" },
    data: {
      clubName: body.clubName,
      address: body.address,
      phone: body.phone,
      currency: body.currency,
      defaultHourlyRate: Number(body.defaultHourlyRate),
      taxPercent: Number(body.taxPercent ?? 0),
      billingMethod: body.billingMethod,
      receiptFooter: body.receiptFooter,
    },
  });
  await logActivity({
    userId: user!.id,
    action: "UPDATE",
    entity: "Setting",
    details: `${user!.name} updated club settings`,
  });
  return NextResponse.json({ settings });
}
