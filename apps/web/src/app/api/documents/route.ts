import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function apiBaseUrl() {
  return (process.env.API_BASE_URL ?? "http://127.0.0.1:43110").replace(/\/$/, "");
}

export async function GET() {
  try {
    const response = await fetch(`${apiBaseUrl()}/v1/documents`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    const payload: unknown = await response.json();
    return NextResponse.json(payload, {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { message: "The web server could not reach the API." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
