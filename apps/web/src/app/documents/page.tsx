import type { Metadata } from "next";
import { DocumentsBoard, type DocumentRow, type DocumentsSnapshot } from "@/components/documents-board";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documents · In progress",
};

function apiBaseUrl() {
  return (process.env.API_BASE_URL ?? "http://127.0.0.1:43110").replace(/\/$/, "");
}

async function loadDocuments(): Promise<DocumentsSnapshot> {
  try {
    const response = await fetch(`${apiBaseUrl()}/v1/documents`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message =
        payload && typeof payload === "object" && "message" in payload
          ? String((payload as { message?: unknown }).message)
          : "The document list failed.";
      return { state: "error", message };
    }
    const rows = (payload as { documents?: DocumentRow[] }).documents;
    return { state: "ready", documents: Array.isArray(rows) ? rows : [] };
  } catch {
    return { state: "error", message: "The web server could not reach the API." };
  }
}

export default async function DocumentsPage() {
  const initial = await loadDocuments();

  return (
    <div className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">
          Documents · In progress
        </p>
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Demo documents</h1>
        <p className="text-muted-foreground">
          These rows are synthetic Harborleaf help-center files, or markdown you posted to the
          API. Harborleaf is not a real company. Status moves from queued to ready after the
          ingest job embeds the chunks. Failed rows keep the error from that job.
        </p>
      </header>
      <DocumentsBoard initial={initial} />
    </div>
  );
}
