"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function AuthForm({
  mode,
  github,
  nextPath,
  oauthError,
}: {
  mode: "sign-in" | "sign-up";
  github: boolean;
  nextPath: string;
  oauthError: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(oauthError ? "GitHub sign-in could not be completed." : null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    const payload =
      mode === "sign-up"
        ? {
            email: String(data.get("email") ?? ""),
            password: String(data.get("password") ?? ""),
            displayName: String(data.get("displayName") ?? ""),
          }
        : {
            email: String(data.get("email") ?? ""),
            password: String(data.get("password") ?? ""),
          };
    try {
      const response = await fetch(mode === "sign-up" ? "/api/auth/sign-up" : "/api/auth/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as { message?: string | string[] };
      if (!response.ok) {
        const message = Array.isArray(body.message) ? body.message.join(" ") : body.message;
        if (response.status === 429) {
          const retry = response.headers.get("retry-after");
          setError(
            retry
              ? `Too many attempts. Try again in ${retry} seconds.`
              : "Too many attempts. Try again shortly.",
          );
        } else {
          setError(message || "The request failed.");
        }
        return;
      }
      router.push(nextPath.startsWith("/") ? nextPath : "/chat");
      router.refresh();
    } catch {
      setError("The browser could not reach the web server.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="max-w-md space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-medium tracking-wide text-progress uppercase">In progress</p>
        <h1 className="font-display text-3xl tracking-tight">
          {mode === "sign-up" ? "Create a local account" : "Sign in"}
        </h1>
        <p className="text-sm text-muted-foreground">
          This is a portfolio practice app. A new account is an admin of its own empty workspace.
          It is not a customer account.
        </p>
      </header>
      <form onSubmit={onSubmit} className="space-y-3">
        {mode === "sign-up" ? (
          <label className="block text-sm">
            Display name
            <input
              name="displayName"
              required
              minLength={1}
              maxLength={80}
              className="mt-1 w-full rounded-md border bg-background px-3 py-2"
            />
          </label>
        ) : null}
        <label className="block text-sm">
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="username"
            className="mt-1 w-full rounded-md border bg-background px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Password
          <input
            name="password"
            type="password"
            required
            minLength={mode === "sign-up" ? 12 : 1}
            autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
            className="mt-1 w-full rounded-md border bg-background px-3 py-2"
          />
        </label>
        {error ? (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Working…" : mode === "sign-up" ? "Create account" : "Sign in"}
        </Button>
      </form>
      {github ? (
        <p>
          <a className="text-sm underline" href="/api/auth/oauth/github">
            Continue with GitHub
          </a>
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {mode === "sign-up" ? (
          <Link className="underline" href="/sign-in">
            Already have an account
          </Link>
        ) : (
          <Link className="underline" href="/sign-up">
            Create an account
          </Link>
        )}
      </p>
    </div>
  );
}
