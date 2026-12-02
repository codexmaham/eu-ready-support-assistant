import { NextResponse } from "next/server";
import { apiBaseUrl, assertSameOrigin, readSetCookie, writeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const body = await request.text();
  const response = await fetch(`${apiBaseUrl()}/v1/auth/sign-in`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    cache: "no-store",
  });
  const payload = (await response.json()) as { accessToken?: string; user?: unknown };
  const headers = new Headers({ "Cache-Control": "no-store" });
  const retry = response.headers.get("retry-after");
  if (retry) {
    headers.set("Retry-After", retry);
  }
  if (!response.ok || !payload.accessToken) {
    return NextResponse.json(payload, { status: response.status, headers });
  }
  await writeSession(payload.accessToken, readSetCookie(response, "esa_refresh"));
  return NextResponse.json({ user: payload.user }, { headers });
}
