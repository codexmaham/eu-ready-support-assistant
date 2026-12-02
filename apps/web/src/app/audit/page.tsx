import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuditLog, type AuditPage } from "@/components/audit-log";
import { authedFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Audit log · In progress",
};

async function loadFirstPage(): Promise<{ state: "ready"; page: AuditPage } | { state: "error"; message: string }> {
  let response: Response;
  try {
    response = await authedFetch("/v1/audit?limit=25", { signal: AbortSignal.timeout(8_000) });
  } catch {
    return { state: "error", message: "The web server could not reach the API." };
  }
  if (response.status === 401) {
    redirect("/sign-in?next=/audit");
  }
  if (response.status === 403) {
    return { state: "error", message: "Only a workspace admin can read the audit log." };
  }
  if (!response.ok) {
    return { state: "error", message: "The audit log failed to load." };
  }
  return { state: "ready", page: (await response.json()) as AuditPage };
}

export default async function AuditPageView() {
  const result = await loadFirstPage();
  return (
    <div className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">Audit log · In progress</p>
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Audit log</h1>
        <p className="text-muted-foreground">
          Append-only record of sign-ins, failed sign-ins, uploads, deletes, erasures, exports, and
          role changes in this workspace. Rows hold ids, action names, and counts. They do not
          hold emails, names, IP addresses, or question text. Admins only.
        </p>
      </header>
      {result.state === "ready" ? (
        <AuditLog initial={result.page} />
      ) : (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {result.message}
        </p>
      )}
    </div>
  );
}
