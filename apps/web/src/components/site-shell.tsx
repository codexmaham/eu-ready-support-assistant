import { AccountMenu } from "@/components/account-menu";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { SiteNav } from "@/components/site-nav";
import { loadSession } from "@/lib/session";

export async function SiteShell({ children }: { children: React.ReactNode }) {
  const user = await loadSession();
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col md:flex-row">
        <aside className="border-b bg-sidebar px-4 py-4 md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-b-0 md:px-4 md:py-6">
          <div className="mb-4 flex items-start justify-between gap-3 md:block">
            <div>
              <p className="font-display text-xl leading-none tracking-tight">EU-ready</p>
              <p className="mt-1 text-sm text-muted-foreground">Support Assistant</p>
            </div>
            <Badge className="bg-progress text-progress-foreground md:mt-3">In progress</Badge>
          </div>
          <SiteNav />
          <AccountMenu user={user} />
          <div className="mt-4 hidden md:mt-auto md:block">
            <Separator className="mb-4" />
            <p className="text-xs leading-5 text-muted-foreground">
              Portfolio practice
              <br />
              Syeda Maham Fatima
              <br />
              Lahore
              <br />
              Not a production system
            </p>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="border-b bg-progress/10 px-4 py-2 text-sm sm:px-8">
            <span className="font-medium">In progress.</span> Portfolio practice, not a production
            system. Ask and documents require a sign-in. Redaction is pattern based and this is not
            a legal compliance claim.
          </p>
          <main id="content" className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
