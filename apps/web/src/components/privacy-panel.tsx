"use client";

import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

type ErasureState =
  | { state: "idle" }
  | { state: "working"; id: string; token: string; status: string }
  | { state: "done"; receipt: unknown }
  | { state: "error"; message: string };

export function PrivacyPanel({ retentionDays }: { retentionDays: number | null }) {
  const [erasure, setErasure] = useState<ErasureState>({ state: "idle" });

  async function poll(id: string, token: string) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const response = await fetch("/api/privacy/erasure/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, token }),
      });
      const payload = (await response.json()) as { status?: string; receipt?: unknown; errorMessage?: string; message?: string };
      if (!response.ok) {
        setErasure({ state: "error", message: payload.message ?? "Could not read the erasure status." });
        return;
      }
      if (payload.status === "completed") {
        setErasure({ state: "done", receipt: payload.receipt });
        return;
      }
      if (payload.status === "failed") {
        setErasure({ state: "error", message: payload.errorMessage ?? "Erasure failed. You can request it again." });
        return;
      }
      setErasure({ state: "working", id, token, status: payload.status ?? "requested" });
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    setErasure({ state: "error", message: "Erasure is still running. Keep the receipt token and check later." });
  }

  async function requestErasure() {
    const sure = window.confirm(
      "Erase your account? This deletes your account, sessions, sign-in links, ask history, and the documents you uploaded. It cannot be undone.",
    );
    if (!sure) {
      return;
    }
    const response = await fetch("/api/privacy/erasure", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const payload = (await response.json()) as { id?: string; receiptToken?: string | null; message?: string };
    if (!response.ok || !payload.id) {
      setErasure({ state: "error", message: payload.message ?? "The erasure request failed." });
      return;
    }
    if (!payload.receiptToken) {
      setErasure({ state: "error", message: "An erasure request already exists for this account." });
      return;
    }
    setErasure({ state: "working", id: payload.id, token: payload.receiptToken, status: "requested" });
    await poll(payload.id, payload.receiptToken);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-base font-medium">Download my data</h2>
        <p className="text-sm text-muted-foreground">
          A JSON file with your profile, sign-in methods, session dates, ask history (redacted
          questions only), the documents you uploaded, and audit events about you. Password and
          token hashes are not included.
        </p>
        <a href="/api/privacy/export" className={buttonVariants()}>
          Download JSON
        </a>
      </section>
      <section className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-base font-medium">Erase my account</h2>
        <p className="text-sm text-muted-foreground">
          Runs as a background job and returns a receipt with ids and counts. Ask history is also
          deleted automatically after {retentionDays ?? "the configured number of"} days. The last
          admin of a workspace with other people must promote someone first.
        </p>
        {erasure.state === "idle" ? (
          <Button type="button" variant="destructive" onClick={() => void requestErasure()}>
            Request erasure
          </Button>
        ) : null}
        {erasure.state === "working" ? (
          <p className="text-sm" aria-live="polite">
            Erasure {erasure.status}. Receipt token (keep it to check later):{" "}
            <span className="font-mono text-xs break-all">{erasure.token}</span>
          </p>
        ) : null}
        {erasure.state === "done" ? (
          <div className="space-y-2 text-sm" aria-live="polite">
            <p className="font-medium">Erasure completed. You are signed out.</p>
            <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs">
              {JSON.stringify(erasure.receipt, null, 2)}
            </pre>
          </div>
        ) : null}
        {erasure.state === "error" ? (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {erasure.message}
          </p>
        ) : null}
      </section>
    </div>
  );
}
