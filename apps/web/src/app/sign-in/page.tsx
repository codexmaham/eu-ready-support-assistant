import { AuthForm } from "@/components/auth-form";
import { apiBaseUrl } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const github = await githubEnabled();
  return (
    <AuthForm
      mode="sign-in"
      github={github}
      nextPath={params.next && params.next.startsWith("/") ? params.next : "/chat"}
      oauthError={params.error === "oauth"}
    />
  );
}

async function githubEnabled() {
  try {
    const response = await fetch(`${apiBaseUrl()}/v1/meta`, { cache: "no-store" });
    if (!response.ok) {
      return false;
    }
    const meta = (await response.json()) as { oauth?: { github?: boolean } };
    return meta.oauth?.github === true;
  } catch {
    return false;
  }
}
