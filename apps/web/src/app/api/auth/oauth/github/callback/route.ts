import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { apiBaseUrl, readSetCookie, writeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = (await cookies()).get("esa_oauth_state")?.value;
  if (!code || !state || !expected || expected !== state) {
    return NextResponse.redirect(new URL("/sign-in?error=oauth", url.origin));
  }
  const response = await fetch(
    `${apiBaseUrl()}/v1/auth/oauth/github/callback?${new URLSearchParams({ code, state })}`,
    { cache: "no-store" },
  );
  const payload = (await response.json()) as { accessToken?: string };
  if (!response.ok || !payload.accessToken) {
    return NextResponse.redirect(new URL("/sign-in?error=oauth", url.origin));
  }
  await writeSession(payload.accessToken, readSetCookie(response, "esa_refresh"));
  const next = NextResponse.redirect(new URL("/chat", url.origin));
  next.cookies.set("esa_oauth_state", "", { path: "/api/auth/oauth", maxAge: 0 });
  return next;
}
