"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type AuditEvent = {
  id: string;
  occurredAt: string;
  actorType: string;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  requestId: string | null;
  metadata: Record<string, unknown>;
};

export type AuditPage = { events: AuditEvent[]; nextCursor: string | null };

function shortId(value: string | null) {
  return value ? `${value.slice(0, 8)}…` : "—";
}

export function AuditLog({ initial }: { initial: AuditPage }) {
  const [events, setEvents] = useState(initial.events);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function more() {
    if (!cursor) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/audit?cursor=${encodeURIComponent(cursor)}`, { cache: "no-store" });
      const payload = (await response.json()) as AuditPage & { message?: string };
      if (!response.ok) {
        setError(payload.message ?? "Could not load more events.");
        return;
      }
      setEvents((current) => [...current, ...payload.events]);
      setCursor(payload.nextCursor);
    } catch {
      setError("The browser could not reach the web server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {events.length === 0 ? <p className="text-sm text-muted-foreground">No audit events yet.</p> : null}
      {events.length > 0 ? (
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">Audit events for this workspace, newest first</caption>
            <thead className="border-b text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">When (UTC)</th>
                <th scope="col" className="px-3 py-2 font-medium">Action</th>
                <th scope="col" className="px-3 py-2 font-medium">Actor</th>
                <th scope="col" className="px-3 py-2 font-medium">Target</th>
                <th scope="col" className="px-3 py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id} className="border-b align-top last:border-b-0">
                  <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                    {event.occurredAt.replace("T", " ").slice(0, 19)}
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant={event.action.includes("failed") ? "destructive" : "outline"}>{event.action}</Badge>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {event.actorType}
                    {event.actorUserId ? ` ${shortId(event.actorUserId)}` : ""}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {event.targetType ?? "—"} {shortId(event.targetId)}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs break-all">{JSON.stringify(event.metadata)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {cursor ? (
        <Button type="button" variant="outline" onClick={() => void more()} disabled={loading}>
          {loading ? "Loading…" : "Load older events"}
        </Button>
      ) : null}
    </div>
  );
}
