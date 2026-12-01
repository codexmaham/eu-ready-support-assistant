import { NextResponse } from "next/server";
import { loadApiStatus } from "@/lib/api-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await loadApiStatus();
  return NextResponse.json(status, {
    status: status.state === "up" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
