import { NextResponse } from "next/server";
import { assertSameOrigin, authedFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const response = await authedFetch("/v1/ask", {
    method: "POST",
    body: await request.text(),
    signal: AbortSignal.timeout(120_000),
  });
  const payload: unknown = await response.json().catch(() => ({ message: "The API returned an unreadable body." }));
  const headers = new Headers({ "Cache-Control": "no-store" });
  const retry = response.headers.get("retry-after");
  if (retry) {
    headers.set("Retry-After", retry);
  }
  return NextResponse.json(payload, { status: response.status, headers });
}
