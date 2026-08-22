import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { getDashboard } from "@/server/club";

export async function GET() {
  const { error } = await requireUser();
  if (error) return error;
  const data = await getDashboard();
  return NextResponse.json(data);
}
