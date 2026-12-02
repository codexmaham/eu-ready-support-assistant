import { assertSameOrigin } from "@/lib/session";
import { proxyJson } from "@/lib/proxy";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  return proxyJson("/v1/privacy/erasure", { method: "POST", body: await request.text() });
}
