"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type DocumentRow = {
  id: string;
  title: string;
  sourceUri: string;
  status: "queued" | "processing" | "ready" | "failed";
  errorMessage: string | null;
  chunkCount: number;
  updatedAt: string;
};

export type DocumentsSnapshot =
  | { state: "ready"; documents: DocumentRow[] }
  | { state: "error"; message: string };

const statusVariant = {
  queued: "outline",
  processing: "secondary",
  ready: "default",
  failed: "destructive",
} as const;

export function DocumentsBoard({
  initial,
  role,
  redactOnIngest,
}: {
  initial: DocumentsSnapshot;
  role: "ADMIN" | "MEMBER";
  redactOnIngest: boolean | null;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [redact, setRedact] = useState(redactOnIngest);

  async function toggleRedaction(next: boolean) {
    const response = await fetch("/api/workspace/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ redactDocumentsOnIngest: next }),
    });
    if (!response.ok) {
      setSnapshot({ state: "error", message: "Could not change the ingest redaction setting." });
      return;
    }
    setRedact(next);
    setNotice(next ? "New uploads will be redacted before storage and embedding." : "New uploads are stored as written.");
  }

  async function erase(id: string, title: string) {
    const sure = window.confirm(
      `Erase "${title}" permanently? The document, its chunks, and their vectors are deleted. This cannot be undone.`,
    );
    if (!sure) {
      return;
    }
    const response = await fetch(`/api/documents/${id}/erase`, { method: "POST" });
    const payload = (await response.json().catch(() => ({}))) as {
      chunksDeleted?: number;
      embeddingsDeleted?: number;
      message?: string;
    };
    if (!response.ok) {
      setSnapshot({ state: "error", message: payload.message ?? "Erase failed." });
      return;
    }
    setNotice(
      `Erased. ${payload.chunksDeleted ?? 0} chunks and ${payload.embeddingsDeleted ?? 0} vectors deleted.`,
    );
    await refresh();
  }

  async function refresh() {
    setLoading(true);
    try {
      const response = await fetch("/api/documents", { cache: "no-store" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          payload && typeof payload === "object" && "message" in payload
            ? String((payload as { message?: unknown }).message)
            : "The document list failed.";
        setSnapshot({ state: "error", message });
        return;
      }
      const rows = (payload as { documents?: DocumentRow[] }).documents;
      setSnapshot({ state: "ready", documents: Array.isArray(rows) ? rows : [] });
    } catch {
      setSnapshot({ state: "error", message: "The browser could not reach the web server." });
    } finally {
      setLoading(false);
    }
  }

  const documents = snapshot.state === "ready" ? snapshot.documents : null;

  async function remove(id: string) {
    const response = await fetch(`/api/documents/${id}`, { method: "DELETE" });
    if (response.status === 403) {
      setSnapshot({ state: "error", message: "You do not have access to delete documents." });
      return;
    }
    if (response.status === 401) {
      setSnapshot({ state: "error", message: "Your session ended. Sign in again." });
      return;
    }
    if (!response.ok && response.status !== 204) {
      setSnapshot({ state: "error", message: "Delete failed." });
      return;
    }
    await refresh();
  }

  return (
    <div className="space-y-4">
      {role === "ADMIN" ? (
        <form
          className="space-y-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            void fetch("/api/documents", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                title: String(data.get("title") ?? ""),
                body: String(data.get("body") ?? ""),
              }),
            }).then(async (response) => {
              if (response.status === 403) {
                setSnapshot({ state: "error", message: "You do not have access to upload documents." });
                return;
              }
              if (response.status === 429) {
                setSnapshot({ state: "error", message: "Too many uploads. Try again shortly." });
                return;
              }
              if (!response.ok) {
                setSnapshot({ state: "error", message: "Upload failed." });
                return;
              }
              form.reset();
              await refresh();
            });
          }}
        >
          <p className="text-sm font-medium">Upload markdown</p>
          {redact !== null ? (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={redact}
                onChange={(event) => void toggleRedaction(event.currentTarget.checked)}
              />
              Redact personal data in uploads before storage and embedding (workspace setting)
            </label>
          ) : null}
          <input name="title" required placeholder="Title" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
          <textarea name="body" required minLength={1} rows={4} placeholder="Markdown" className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
          <Button type="submit">Queue ingest</Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">Members can read documents. Only an admin can upload, delete, or erase.</p>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {loading
            ? "Loading documents…"
            : documents
              ? `${documents.length} documents`
              : "Not loaded"}
        </p>
        <Button type="button" variant="outline" onClick={() => void refresh()} disabled={loading}>
          Refresh
        </Button>
      </div>
      {notice ? (
        <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      ) : null}
      {snapshot.state === "error" ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {snapshot.message}
        </p>
      ) : null}
      {documents && documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No documents yet. Seed the fictional Harborleaf help center, or POST markdown to{" "}
          <span className="font-mono text-xs">/v1/documents</span>.
        </p>
      ) : null}
      {documents && documents.length > 0 ? (
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <caption className="sr-only">Ingested demo documents and their status</caption>
            <thead className="border-b text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Title
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Status
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Chunks
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Source
                </th>
                {role === "ADMIN" ? (
                  <th scope="col" className="px-3 py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {documents.map((document) => (
                <tr key={document.id} className="border-b last:border-b-0">
                  <th scope="row" className="px-3 py-3 font-medium">
                    {document.title}
                  </th>
                  <td className="px-3 py-3">
                    <Badge variant={statusVariant[document.status]}>{document.status}</Badge>
                    {document.errorMessage ? (
                      <p className="mt-1 text-xs text-destructive">{document.errorMessage}</p>
                    ) : null}
                  </td>
                  <td className="px-3 py-3">{document.chunkCount}</td>
                  <td className="px-3 py-3 font-mono text-xs">{document.sourceUri}</td>
                  {role === "ADMIN" ? (
                    <td className="space-x-3 px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        className="underline"
                        title="Hides the document from search. Chunks and vectors stay in the database."
                        onClick={() => void remove(document.id)}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        className="text-destructive underline"
                        title="Deletes the document, its chunks, and their vectors."
                        onClick={() => void erase(document.id, document.title)}
                      >
                        Erase permanently
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
