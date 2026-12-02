import { NextResponse } from "next/server";
import { apiBaseUrl } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const response = await fetch(`${apiBaseUrl()}/v1/auth/oauth/github`, {
    redirect: "manual",
    cache: "no-store",
  });
  const location = response.headers.get("location");
  if (!location) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  const state = new URL(location).searchParams.get("state");
  const next = NextResponse.redirect(location);
  if (state) {
    next.cookies.set("esa_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth/oauth",
      maxAge: 600,
    });
  }
  return next;
}
