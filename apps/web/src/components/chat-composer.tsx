"use client";

import type { FormEvent, KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function ChatComposer({
  pending,
  onAsk,
}: {
  pending: boolean;
  onAsk: (question: string) => void;
}) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const question = String(data.get("question") ?? "").trim();
    if (!question || pending) {
      return;
    }
    onAsk(question);
    event.currentTarget.reset();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form onSubmit={onSubmit} className="border-t px-4 py-4" aria-describedby="composer-note">
      <label htmlFor="question" className="mb-2 block text-sm font-medium">
        Question
      </label>
      <Textarea
        id="question"
        name="question"
        required
        minLength={3}
        rows={3}
        disabled={pending}
        onKeyDown={onKeyDown}
        placeholder="Ask about the Harborleaf demo documents"
        className="min-h-24 resize-none"
      />
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p id="composer-note" className="text-sm text-muted-foreground">
          Enter sends. Shift+Enter adds a line. Answers use retrieved demo chunks only.
        </p>
        <Button type="submit" disabled={pending}>
          {pending ? "Asking…" : "Send"}
        </Button>
      </div>
    </form>
  );
}
