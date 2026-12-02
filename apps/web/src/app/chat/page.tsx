import type { Metadata } from "next";
import { ChatPanel } from "@/components/chat-panel";
import { StatusPanel } from "@/components/status-panel";
import { loadApiStatus } from "@/lib/api-status";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ask · In progress",
};

export default async function ChatPage() {
  const status = await loadApiStatus();

  return (
    <div className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">
          Ask · In progress
        </p>
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Ask the demo documents</h1>
        <p className="text-muted-foreground">
          A question is embedded and compared with your workspace&apos;s Harborleaf chunks. If
          nothing is close enough, the answer is that the assistant does not know. With no API
          key, the reply is extractive text from those chunks, not a language model. Emails, phone
          numbers, IBANs, card numbers, IP addresses, and cued names are redacted before the
          question is embedded, stored, or logged. Detection is pattern based and can miss things.
        </p>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <ChatPanel />
        <StatusPanel
          initial={status}
          note="The status card still calls health, readiness, and meta. Asking uses a separate route."
        />
      </div>
    </div>
  );
}
