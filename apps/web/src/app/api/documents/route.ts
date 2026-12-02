import { NextResponse } from "next/server";
import { assertSameOrigin, authedFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

function jsonResponse(response: Response, payload: unknown) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const retry = response.headers.get("retry-after");
  if (retry) {
    headers.set("Retry-After", retry);
  }
  return NextResponse.json(payload, { status: response.status, headers });
}

export async function GET() {
  const response = await authedFetch("/v1/documents", { signal: AbortSignal.timeout(8_000) });
  const payload: unknown = await response.json().catch(() => ({ message: "The API returned an unreadable body." }));
  return jsonResponse(response, payload);
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const response = await authedFetch("/v1/documents", {
    method: "POST",
    body: await request.text(),
  });
  const payload: unknown = await response.json().catch(() => ({ message: "The API returned an unreadable body." }));
  return jsonResponse(response, payload);
}
