import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { apiBaseUrl, assertSameOrigin, clearSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const refresh = (await cookies()).get("esa_refresh")?.value;
  if (refresh) {
    await fetch(`${apiBaseUrl()}/v1/auth/sign-out`, {
      method: "POST",
      headers: { cookie: `esa_refresh=${encodeURIComponent(refresh)}` },
      cache: "no-store",
    }).catch(() => undefined);
  }
  await clearSession();
  return new NextResponse(null, { status: 204 });
}
