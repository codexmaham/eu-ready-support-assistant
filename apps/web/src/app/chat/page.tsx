import type { Metadata } from "next";
import { ChatComposer } from "@/components/chat-composer";
import { StatusPanel } from "@/components/status-panel";
import { loadApiStatus } from "@/lib/api-status";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Chat shell · In progress",
};

export default async function ChatPage() {
  const status = await loadApiStatus();

  return (
    <div className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">
          Chat shell · In progress
        </p>
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">No conversation</h1>
        <p className="text-muted-foreground">
          This page proves the web app can reach the API. It does not send a prompt, retrieve a
          document, or call a model. The box below stays disabled.
        </p>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <section aria-label="Conversation" className="flex min-h-[28rem] flex-col rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="border-b px-4 py-3">
            <h2 className="font-heading text-base font-medium">Messages</h2>
          </div>
          <div className="flex flex-1 flex-col items-start justify-center px-4 py-10">
            <ol aria-label="Messages" className="w-full" />
            <p className="max-w-sm text-sm text-muted-foreground">
              No messages. Slice 1 does not create them, including a greeting. When asking exists,
              replies will have to cite retrieved demo sources. That path is not built.
            </p>
          </div>
          <ChatComposer />
        </section>
        <StatusPanel
          initial={status}
          note="The chat page loads this by calling the API from the web server, then you can check again."
        />
      </div>
    </div>
  );
}
