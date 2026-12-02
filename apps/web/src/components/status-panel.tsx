"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { UpstreamStatus } from "@/lib/api-status";

function capabilityLine(meta: Record<string, unknown>, keys: string[]) {
  const capabilities = meta.capabilities;
  if (typeof capabilities !== "object" || capabilities === null) {
    return "unknown";
  }
  const record = capabilities as Record<string, unknown>;
  const values = keys.map((key) => record[key] === true);
  if (values.every(Boolean)) {
    return "On";
  }
  if (values.every((value) => !value)) {
    return "Off";
  }
  return "Partial";
}

function databaseStatus(ready: Record<string, unknown>) {
  const details = ready.details;
  if (typeof details !== "object" || details === null) {
    return "unknown";
  }
  const database = (details as { database?: { status?: unknown } }).database;
  return typeof database?.status === "string" ? database.status : "unknown";
}

export function StatusPanel({
  initial,
  note,
}: {
  initial: UpstreamStatus;
  note: string;
}) {
  const [status, setStatus] = useState(initial);
  const [pending, setPending] = useState(false);
  const [browserMs, setBrowserMs] = useState<number | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);

  async function recheck() {
    setPending(true);
    setClientError(null);
    const started = performance.now();
    try {
      const response = await fetch("/api/upstream-health", { cache: "no-store" });
      const body = (await response.json()) as UpstreamStatus;
      setBrowserMs(Math.round(performance.now() - started));
      if (body && (body.state === "up" || body.state === "down")) {
        setStatus(body);
        return;
      }
      setStatus({
        state: "down",
        checkedAt: new Date().toISOString(),
        durationMs: 0,
        message: "The status route returned a payload this page does not understand.",
        healthStatus: response.status,
        readyStatus: null,
        metaStatus: null,
        requestIds: { health: null, ready: null, meta: null },
        details: body,
      });
    } catch (error) {
      setBrowserMs(Math.round(performance.now() - started));
      setClientError(
        error instanceof Error
          ? error.message
          : "The browser could not reach the status route.",
      );
    } finally {
      setPending(false);
    }
  }

  const reachable = status.state === "up";

  return (
    <Card aria-live="polite">
      <CardHeader>
        <CardTitle>{reachable ? "API reachable" : "API not ready"}</CardTitle>
        <CardDescription>
          {note} Reachable means health, ready, and meta all returned 200. It does not mean a
          question was answered.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          {status.state === "down"
            ? status.message
            : "Health, ready, and meta all returned 200."}
        </p>
        {status.state === "up" ? (
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Liveness</dt>
              <dd>{String(status.health.status ?? "ok")}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Database</dt>
              <dd>{databaseStatus(status.ready)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Slice</dt>
              <dd>{String(status.meta.slice ?? status.health.slice ?? "1")}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ask / retrieval / embeddings</dt>
              <dd>{capabilityLine(status.meta, ["ask", "retrieval", "embeddings"])}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Sign-in</dt>
              <dd>{capabilityLine(status.meta, ["auth"])}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Redaction / erasure / audit</dt>
              <dd>{capabilityLine(status.meta, ["piiRedaction", "erasure", "auditLog"])}</dd>
            </div>
          </dl>
        ) : (
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">GET /health</dt>
              <dd>{status.healthStatus ?? "no response"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">GET /ready</dt>
              <dd>{status.readyStatus ?? "no response"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">GET /v1/meta</dt>
              <dd>{status.metaStatus ?? "no response"}</dd>
            </div>
          </dl>
        )}
        <div className="space-y-1 font-mono text-xs text-muted-foreground">
          <p>Checked {status.checkedAt}</p>
          <p>Web server calls: {status.durationMs} ms</p>
          {browserMs !== null ? <p>Browser round trip to the status route: {browserMs} ms</p> : null}
          <p>health {status.requestIds.health ?? "—"}</p>
          <p>ready {status.requestIds.ready ?? "—"}</p>
          <p>meta {status.requestIds.meta ?? "—"}</p>
        </div>
        {status.state === "down" && status.details ? (
          <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs">
            {JSON.stringify(status.details, null, 2)}
          </pre>
        ) : null}
        {clientError ? (
          <p className="text-sm text-destructive" role="alert">
            The last recheck did not finish. {clientError} The status above is the previous result.
          </p>
        ) : null}
        <Button type="button" variant="outline" onClick={recheck} disabled={pending}>
          {pending ? "Checking…" : "Check again"}
        </Button>
      </CardContent>
    </Card>
  );
}
