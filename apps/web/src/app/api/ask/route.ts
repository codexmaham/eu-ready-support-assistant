import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function apiBaseUrl() {
  return (process.env.API_BASE_URL ?? "http://127.0.0.1:43110").replace(/\/$/, "");
}

export async function POST(request: Request) {
  let question = "";
  try {
    const body = (await request.json()) as { question?: unknown };
    question = typeof body.question === "string" ? body.question : "";
  } catch {
    return NextResponse.json({ message: "Send a JSON question." }, { status: 400 });
  }

  try {
    const response = await fetch(`${apiBaseUrl()}/v1/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question }),
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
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
