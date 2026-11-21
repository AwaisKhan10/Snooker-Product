import { NextRequest, NextResponse } from "next/server";
import { setAuthCookie } from "@/lib/auth";
import { findUserByEmail } from "@/server/firestore-club";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    const e = String(email || "").toLowerCase().trim();
    const user = await findUserByEmail(e);
    if (!user) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }
    if (!user.active) {
      return NextResponse.json({ error: "This account is blocked. Contact the owner." }, { status: 403 });
    }
    const expected = user.password || (user.role === "ADMIN" ? "admin123" : "staff123");
    if (String(password || "") !== expected) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }
    const session = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: (user.role === "ADMIN" ? "ADMIN" : "STAFF") as "ADMIN" | "STAFF",
    };
    await setAuthCookie(session);
    return NextResponse.json({ user: session });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Login failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
