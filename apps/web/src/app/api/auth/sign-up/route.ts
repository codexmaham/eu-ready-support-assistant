import { NextResponse } from "next/server";
import { apiBaseUrl, assertSameOrigin, readSetCookie, writeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const response = await fetch(`${apiBaseUrl()}/v1/auth/sign-up`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: await request.text(),
    cache: "no-store",
  });
  const payload = (await response.json()) as { accessToken?: string; user?: unknown };
  if (!response.ok || !payload.accessToken) {
    return NextResponse.json(payload, { status: response.status, headers: { "Cache-Control": "no-store" } });
  }
  await writeSession(payload.accessToken, readSetCookie(response, "esa_refresh"));
  return NextResponse.json({ user: payload.user }, { headers: { "Cache-Control": "no-store" } });
}
