"use client";

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function ChatComposer() {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <form onSubmit={onSubmit} className="border-t px-4 py-4" aria-describedby="composer-note">
      <label htmlFor="question" className="mb-2 block text-sm font-medium">
        Question
      </label>
      <Textarea
        id="question"
        name="question"
        disabled
        rows={3}
        placeholder="Asking is not available in this slice"
        className="min-h-24 resize-none"
      />
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p id="composer-note" className="text-sm text-muted-foreground">
          Nothing is sent. There is no model behind this box.
        </p>
        <Button type="submit" disabled>
          Send
        </Button>
      </div>
    </form>
  );
}
