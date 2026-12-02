import { assertSameOrigin } from "@/lib/session";
import { proxyJson } from "@/lib/proxy";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) {
    return blocked;
  }
  return proxyJson("/v1/workspace/settings", { method: "PATCH", body: await request.text() });
}
