import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DocumentsBoard, type DocumentRow, type DocumentsSnapshot } from "@/components/documents-board";
import { authedFetch, loadSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documents · In progress",
};

async function loadDocuments(): Promise<DocumentsSnapshot> {
  let response: Response;
  try {
    response = await authedFetch("/v1/documents", { signal: AbortSignal.timeout(8_000) });
  } catch {
    return { state: "error", message: "The web server could not reach the API." };
  }
  if (response.status === 401) {
    redirect("/sign-in?next=/documents");
  }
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
}

async function loadRedactOnIngest(): Promise<boolean | null> {
  try {
    const response = await authedFetch("/v1/workspace", { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as { redactDocumentsOnIngest?: unknown };
    return typeof body.redactDocumentsOnIngest === "boolean" ? body.redactDocumentsOnIngest : null;
  } catch {
    return null;
  }
}

export default async function DocumentsPage() {
  const [initial, user, redactOnIngest] = await Promise.all([
    loadDocuments(),
    loadSession(),
    loadRedactOnIngest(),
  ]);

  return (
    <div className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">
          Documents · In progress
        </p>
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Demo documents</h1>
        <p className="text-muted-foreground">
          These rows belong to your workspace. Harborleaf is not a real company. Admins can
          upload, delete, and erase. Delete only hides a document from search; erase removes the
          document, its chunks, and their vectors. Members can read the list and ask questions.
        </p>
      </header>
      <DocumentsBoard
        initial={initial}
        role={user?.role ?? "MEMBER"}
        redactOnIngest={user?.role === "ADMIN" ? redactOnIngest : null}
      />
    </div>
  );
}
