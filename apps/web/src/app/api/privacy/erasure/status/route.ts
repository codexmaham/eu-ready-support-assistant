import { NextResponse } from "next/server";
import { apiBaseUrl, assertSameOrigin, clearSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * POST so the receipt token travels in a body, not a URL that ends up in logs.
 * No session is needed: after erasure the account no longer exists.
 */
export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; token?: unknown };
  const id = typeof body.id === "string" ? body.id : "";
  const token = typeof body.token === "string" ? body.token : "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || token.length === 0) {
    return NextResponse.json({ message: "Missing request id or receipt token." }, { status: 400 });
  }
  const response = await fetch(`${apiBaseUrl()}/v1/privacy/erasure/${id}`, {
    headers: { "x-erasure-receipt-token": token },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const payload = (await response.json().catch(() => ({ message: "Unreadable status." }))) as {
    status?: string;
  };
  if (payload.status === "completed") {
    await clearSession();
  }
  return NextResponse.json(payload, { status: response.status, headers: { "Cache-Control": "no-store" } });
}
