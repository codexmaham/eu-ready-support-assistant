import { cookies } from "next/headers";

export type SessionUser = {
  id: string;
  email: string;
  displayName: string;
  role: "ADMIN" | "MEMBER";
  workspaceId: string;
};

const ACCESS = "esa_access";
const REFRESH = "esa_refresh";

export function apiBaseUrl() {
  return (process.env.API_BASE_URL ?? "http://127.0.0.1:43110").replace(/\/$/, "");
}

function secureCookie() {
  return process.env.NODE_ENV === "production";
}

export function readSetCookie(response: Response, name: string) {
  const list =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  const found = list.find((item) => item.startsWith(`${name}=`));
  if (!found) {
    return null;
  }
  const value = found.split(";")[0]?.slice(name.length + 1);
  return value ? decodeURIComponent(value) : null;
}

export async function writeSession(accessToken: string, refreshToken: string | null) {
  const jar = await cookies();
  jar.set(ACCESS, accessToken, {
    httpOnly: true,
    secure: secureCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: 15 * 60,
  });
  if (refreshToken) {
    jar.set(REFRESH, refreshToken, {
      httpOnly: true,
      secure: secureCookie(),
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
  }
}

export async function clearSession() {
  const jar = await cookies();
  const expired = { httpOnly: true, secure: secureCookie(), sameSite: "lax" as const, path: "/", maxAge: 0 };
  jar.set(ACCESS, "", expired);
  jar.set(REFRESH, "", expired);
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) {
    return null;
  }
  const allowed = (process.env.WEB_ORIGINS ?? "http://127.0.0.1:43123,http://localhost:43123")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const host = request.headers.get("host");
  const self = host ? [`http://${host}`, `https://${host}`] : [];
  if (allowed.includes(origin) || self.includes(origin)) {
    return null;
  }
  return Response.json({ message: "Cross-site request blocked." }, { status: 403 });
}

async function refreshAccess(): Promise<string | null> {
  const jar = await cookies();
  const refresh = jar.get(REFRESH)?.value;
  if (!refresh) {
    return null;
  }
  const response = await fetch(`${apiBaseUrl()}/v1/auth/refresh`, {
    method: "POST",
    headers: { cookie: `esa_refresh=${encodeURIComponent(refresh)}` },
    cache: "no-store",
  });
  if (!response.ok) {
    await clearSession();
    return null;
  }
  const body = (await response.json()) as { accessToken?: string };
  const nextRefresh = readSetCookie(response, "esa_refresh");
  if (!body.accessToken) {
    return null;
  }
  await writeSession(body.accessToken, nextRefresh);
  return body.accessToken;
}

export async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const jar = await cookies();
  let access = jar.get(ACCESS)?.value ?? null;
  if (!access) {
    access = await refreshAccess();
  }
  if (!access) {
    return new Response(JSON.stringify({ message: "Sign in required" }), { status: 401 });
  }
  const send = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${token}`);
    if (init.body && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    return fetch(`${apiBaseUrl()}${path}`, { ...init, headers, cache: "no-store" });
  };
  let response = await send(access);
  if (response.status === 401) {
    const next = await refreshAccess();
    if (!next) {
      return response;
    }
    response = await send(next);
  }
  return response;
}

export async function loadSession(): Promise<SessionUser | null> {
  const response = await authedFetch("/v1/auth/me");
  if (!response.ok) {
    return null;
  }
  const user = (await response.json()) as SessionUser;
  return user?.email ? user : null;
}
