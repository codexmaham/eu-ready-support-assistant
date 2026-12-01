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
          Slice 1 · In progress
        </p>
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">
          EU-ready Support Assistant
        </h1>
        <p className="text-lg text-muted-foreground">
          A help-desk shell for a fictional EU SaaS. Staff will eventually ask questions against
          synthetic demo documents. This repository is portfolio practice by Syeda Maham Fatima. It
          is not a client project and it is not deployed as a production service.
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
              <li>This Next.js shell, including an empty chat page.</li>
              <li>A NestJS API with <span className="font-mono text-xs">/health</span>, <span className="font-mono text-xs">/ready</span>, and <span className="font-mono text-xs">/v1/meta</span>.</li>
              <li>PostgreSQL with pgvector, and tables for users, documents, and chunks.</li>
              <li>The status card on this page, read by the web server from that API.</li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>What this slice does not do</CardTitle>
            <CardDescription>Later slices. None of these run today.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5">
              <li>It does not answer questions or call a language model.</li>
              <li>It does not ingest documents or write embeddings.</li>
              <li>It does not sign anyone in, redact text, or erase data.</li>
              <li>It does not record traces or gate a build on an eval suite.</li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Link href="/chat" className={cn(buttonVariants({ size: "lg" }))}>
        Open the chat shell
      </Link>

      <StatusPanel
        initial={status}
        note="This first reading was made by the Next.js server. Check again repeats it from the browser, through the same server route."
      />
    </div>
  );
}
