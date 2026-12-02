import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PrivacyPanel } from "@/components/privacy-panel";
import { authedFetch } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy · In progress",
};

export default async function PrivacyPage() {
  let retentionDays: number | null = null;
  try {
    const response = await authedFetch("/v1/workspace", { signal: AbortSignal.timeout(8_000) });
    if (response.status === 401) {
      redirect("/sign-in?next=/privacy");
    }
    if (response.ok) {
      const body = (await response.json()) as { askHistoryRetentionDays?: number };
      retentionDays = typeof body.askHistoryRetentionDays === "number" ? body.askHistoryRetentionDays : null;
    }
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) {
      throw error;
    }
  }
  return (
    <div className="space-y-6">
      <header className="max-w-2xl space-y-2">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">Privacy · In progress</p>
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Your data</h1>
        <p className="text-muted-foreground">
          Portfolio practice, not a compliance product. Questions are redacted for emails, phone
          numbers, IBANs, card numbers, IP addresses, and cued names before they are searched,
          stored, or logged. Detection is pattern based and will miss some personal data.
        </p>
      </header>
      <PrivacyPanel retentionDays={retentionDays} />
    </div>
  );
}
