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

export function DocumentsBoard({ initial }: { initial: DocumentsSnapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [loading, setLoading] = useState(false);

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

  return (
    <div className="space-y-4">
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
