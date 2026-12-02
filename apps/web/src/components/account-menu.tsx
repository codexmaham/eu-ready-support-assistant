"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SessionUser } from "@/lib/session";

export function AccountMenu({ user }: { user: SessionUser | null }) {
  const router = useRouter();

  async function signOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push("/sign-in");
    router.refresh();
  }

  if (!user) {
    return (
      <p className="mt-4 text-sm">
        <Link className="underline" href="/sign-in">
          Sign in
        </Link>
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-2 text-sm">
      <p className="break-all text-muted-foreground">{user.email}</p>
      <p>
        Role <span className="font-medium">{user.role === "ADMIN" ? "Admin" : "Member"}</span>
      </p>
      <button type="button" className="underline" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}
