import { AuthForm } from "@/components/auth-form";
import { apiBaseUrl } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  let github = false;
  try {
    const response = await fetch(`${apiBaseUrl()}/v1/meta`, { cache: "no-store" });
    if (response.ok) {
      const meta = (await response.json()) as { oauth?: { github?: boolean } };
      github = meta.oauth?.github === true;
    }
  } catch {
    github = false;
  }
  return <AuthForm mode="sign-up" github={github} nextPath="/chat" oauthError={false} />;
}
