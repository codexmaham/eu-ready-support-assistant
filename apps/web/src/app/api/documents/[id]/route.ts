import { NextResponse } from "next/server";
import { assertSameOrigin, authedFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const { id } = await context.params;
  const response = await authedFetch(`/v1/documents/${id}`, { method: "DELETE" });
  if (response.status === 204) {
    return new NextResponse(null, { status: 204 });
  }
  const payload: unknown = await response.json().catch(() => ({ message: "Delete failed." }));
  return NextResponse.json(payload, { status: response.status });
}
