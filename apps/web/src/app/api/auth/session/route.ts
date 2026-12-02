import { NextResponse } from "next/server";
import { loadSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await loadSession();
  if (!user) {
    return NextResponse.json({ message: "Sign in required" }, { status: 401 });
  }
  return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
}
