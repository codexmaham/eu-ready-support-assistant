import Link from "next/link";
import { StatusPanel } from "@/components/status-panel";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { loadApiStatus } from "@/lib/api-status";
import { cn } from "cn";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const status = await loadApiStatus();

  return (
    <div className="space-y-8">
      <header className="max-w-2xl space-y-3">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">
          Slice 4 · In progress
        </p>
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">
          EU-ready Support Assistant
        </h1>
        <p className="text-lg text-muted-foreground">
          A help desk for Harborleaf, a fictional EU invoicing SaaS. Questions are answered from
          synthetic demo documents, with citations. This repository is portfolio practice by Syeda
          Maham Fatima. It is not a client project and it is not a production service.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What this slice runs</CardTitle>
            <CardDescription>The parts that are actually wired.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5">
              <li>Email and password sign-in, with admin and member roles.</li>
              <li>Ingest of markdown for an admin, searched only inside that workspace.</li>
              <li>Ask, with citations, or an explicit &quot;I don&apos;t know&quot; when nothing is close enough.</li>
              <li>Redis rate limits on sign-in, ask, and ingest.</li>
              <li>Pattern-based redaction of emails, phones, IBANs, cards, IPs, and cued names before a question is embedded, stored, or logged.</li>
              <li>Document erasure (chunks and vectors too), account erasure as a background job with a receipt, a JSON export, and ask history retention.</li>
              <li>An append-only audit log that admins can read.</li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>What this slice does not do</CardTitle>
            <CardDescription>Still not built. Do not treat these as available.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5">
              <li>It does not catch every kind of personal data. Free-text names without a cue, addresses, and IDs are not detected.</li>
              <li>It is not a GDPR certification or legal advice.</li>
              <li>It does not record traces or cost, gate a build on an eval suite, run Playwright, or deploy anywhere.</li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/chat" className={cn(buttonVariants({ size: "lg" }))}>
          Ask a question
        </Link>
        <Link href="/documents" className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>
          View documents
        </Link>
      </div>

      <StatusPanel
        initial={status}
        note="This first reading was made by the Next.js server. Check again repeats it from the browser, through the same server route."
      />
    </div>
  );
}
