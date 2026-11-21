import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runClubRequest } from "@/server/firestore-club";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const payload = await req.json();
    const url = String(payload.url || "");
    const method = String(payload.method || "GET").toUpperCase();
    const body = payload.body;
    const init: RequestInit = {
      method,
      ...(body != null ? { body: JSON.stringify(body) } : {}),
    };
    const result = await runClubRequest(url, init, user);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result.data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Request failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
