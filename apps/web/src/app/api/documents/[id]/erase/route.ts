import { assertSameOrigin } from "@/lib/session";
import { proxyJson } from "@/lib/proxy";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  const { id } = await context.params;
  return proxyJson(`/v1/documents/${encodeURIComponent(id)}/erase`, { method: "POST" });
}
