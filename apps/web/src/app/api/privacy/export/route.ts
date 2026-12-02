import { NextResponse } from "next/server";
import { authedFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const response = await authedFetch("/v1/privacy/export", { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => ({ message: "Export failed." }));
    return NextResponse.json(payload, { status: response.status });
  }
  return new NextResponse(await response.text(), {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="my-data.json"',
    },
  });
}
