import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const access = request.cookies.get("esa_access")?.value;
  const refresh = request.cookies.get("esa_refresh")?.value;
  if (access || refresh) {
    return NextResponse.next();
  }
  const url = request.nextUrl.clone();
  url.pathname = "/sign-in";
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/chat", "/documents", "/privacy", "/audit"],
};
