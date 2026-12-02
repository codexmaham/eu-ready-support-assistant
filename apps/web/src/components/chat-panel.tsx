"use client";

import { useState } from "react";
import { ChatComposer } from "@/components/chat-composer";
import { Badge } from "@/components/ui/badge";

type Citation = {
  documentId: string;
  title: string;
  chunkId: string;
  snippet: string;
  score: number;
};

type AskResult = {
  known: boolean;
  mode: "extractive" | "llm";
  answer: string;
  citations: Citation[];
  redaction?: {
    applied: boolean;
    counts: Record<string, number>;
    question: string;
  };
};

function RedactionNote({ redaction }: { redaction: NonNullable<AskResult["redaction"]> }) {
  if (!redaction.applied) {
    return null;
  }
  const summary = Object.entries(redaction.counts)
    .map(([type, count]) => `${count} ${type.toLowerCase()}`)
    .join(", ");
  return (
    <div className="mb-2 rounded-md border border-dashed px-3 py-2 text-xs">
      <Badge variant="secondary">Redacted</Badge>{" "}
      <span className="text-muted-foreground">
        Personal data was replaced before search, storage, and logging ({summary}). Sent as:
      </span>
      <p className="mt-1 font-mono whitespace-pre-wrap">{redaction.question}</p>
    </div>
  );
}

type Turn =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; result: AskResult }
  | { id: string; role: "error"; text: string };

function messageText(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "The API did not return a readable error.";
  }
  const message = (payload as { message?: unknown }).message;
  if (Array.isArray(message)) {
    return message.map(String).join(" ");
  }
  if (typeof message === "string" && message.length > 0) {
    return message;
  }
  return "The request failed.";
}

export function ChatPanel() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  async function onAsk(question: string) {
    const userId = crypto.randomUUID();
    setTurns((current) => [...current, { id: userId, role: "user", text: question }]);
    setPending(true);
    setOpenId(null);
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const retry = response.headers.get("retry-after");
        const text =
          response.status === 401
            ? "Your session ended. Sign in again."
            : response.status === 403
              ? "You do not have access to that action."
              : response.status === 429
                ? `Too many questions. Try again in ${retry ?? "a few"} seconds.`
                : messageText(payload);
        setTurns((current) => [...current, { id: crypto.randomUUID(), role: "error", text }]);
        return;
      }
      setTurns((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "assistant", result: payload as AskResult },
      ]);
    } catch {
      setTurns((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "error",
          text: "The browser could not reach the web server.",
        },
      ]);
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="Conversation"
      className="flex min-h-[28rem] flex-col rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <div className="border-b px-4 py-3">
        <h2 className="font-heading text-base font-medium">Messages</h2>
      </div>
      <div className="flex flex-1 flex-col gap-4 px-4 py-4" aria-live="polite">
        {turns.length === 0 && !pending ? (
          <p className="max-w-sm text-sm text-muted-foreground">
            No messages yet. Ask about the Harborleaf demo, for example how an owner resets a
            staff password. If the documents have not been seeded, the answer will be that the
            assistant does not know.
          </p>
        ) : null}
        <ol className="space-y-4">
          {turns.map((turn) => {
            if (turn.role === "user") {
              return (
                <li key={turn.id} className="text-sm">
                  <p className="font-medium">You</p>
                  <p className="mt-1 whitespace-pre-wrap">{turn.text}</p>
                </li>
              );
            }
            if (turn.role === "error") {
              return (
                <li key={turn.id} role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {turn.text}
                </li>
              );
            }
            const { result } = turn;
            const note = result.redaction ? <RedactionNote redaction={result.redaction} /> : null;
            if (!result.known) {
              return (
                <li key={turn.id} className="rounded-md border border-dashed px-3 py-3 text-sm">
                  {note}
                  <p className="font-medium">I don&apos;t know</p>
                  <p className="mt-1 text-muted-foreground">{result.answer}</p>
                </li>
              );
            }
            return (
              <li key={turn.id} className="text-sm">
                {note}
                <p className="font-medium">
                  {result.mode === "llm" ? "Answer from the language model" : "Extractive answer"}
                </p>
                <p className="mt-1 whitespace-pre-wrap">{result.answer}</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {result.citations.map((citation) => {
                    const selected = openId === citation.chunkId;
                    return (
                      <li key={citation.chunkId}>
                        <button
                          type="button"
                          aria-expanded={selected}
                          aria-controls={selected ? `snippet-${citation.chunkId}` : undefined}
                          className="rounded-4xl bg-secondary px-2 py-1 text-xs text-secondary-foreground"
                          onClick={() => setOpenId(selected ? null : citation.chunkId)}
                        >
                          {citation.title} · {citation.score.toFixed(2)}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {result.citations
                  .filter((citation) => citation.chunkId === openId)
                  .map((citation) => (
                    <div
                      key={citation.chunkId}
                      id={`snippet-${citation.chunkId}`}
                      role="region"
                      aria-label={`Source snippet from ${citation.title}`}
                      className="mt-3 max-w-prose rounded-md bg-muted px-3 py-2"
                    >
                      <Badge variant="outline">Score {citation.score}</Badge>
                      <p className="mt-2 whitespace-pre-wrap">{citation.snippet}</p>
                    </div>
                  ))}
              </li>
            );
          })}
        </ol>
        {pending ? <p className="text-sm text-muted-foreground">Looking through the demo documents…</p> : null}
      </div>
      <ChatComposer pending={pending} onAsk={onAsk} />
    </section>
  );
}
