import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { setAuthCookie, verifyPassword } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export async function POST(req: NextRequest) {
  const { email, password } = await req.json();
  const user = await db.user.findUnique({ where: { email: String(email || "").toLowerCase().trim() } });
  if (!user || !user.active) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }
  const ok = await verifyPassword(String(password || ""), user.passwordHash);
  if (!ok) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }
  const session = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === "ADMIN" ? "ADMIN" as const : "STAFF" as const,
  };
  await setAuthCookie(session);
  await logActivity({
    userId: user.id,
    action: "LOGIN",
    entity: "User",
    entityId: user.id,
    details: `${user.name} signed in`,
  });
  return NextResponse.json({ user: session });
}
