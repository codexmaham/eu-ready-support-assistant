import { proxyJson } from "@/lib/proxy";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = new URLSearchParams();
  const cursor = url.searchParams.get("cursor");
  if (cursor && /^\d{1,19}$/.test(cursor)) {
    params.set("cursor", cursor);
  }
  params.set("limit", "25");
  return proxyJson(`/v1/audit?${params.toString()}`);
}
