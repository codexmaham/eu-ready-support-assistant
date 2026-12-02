import { NextResponse } from "next/server";
import { authedFetch } from "@/lib/session";

/** Forwards an authed API call and returns its JSON with no-store and Retry-After. */
export async function proxyJson(path: string, init: RequestInit = {}) {
  const response = await authedFetch(path, { signal: AbortSignal.timeout(15_000), ...init });
  const headers = new Headers({ "Cache-Control": "no-store" });
  const retry = response.headers.get("retry-after");
  if (retry) {
    headers.set("Retry-After", retry);
  }
  if (response.status === 204) {
    return new NextResponse(null, { status: 204, headers });
  }
  const payload: unknown = await response
    .json()
    .catch(() => ({ message: "The API returned an unreadable body." }));
  return NextResponse.json(payload, { status: response.status, headers });
}
