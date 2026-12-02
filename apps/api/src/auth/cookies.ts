export const REFRESH_COOKIE = 'esa_refresh';
const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function refreshCookieHeader(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${REFRESH_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/v1/auth; Max-Age=${Math.floor(REFRESH_MAX_AGE_MS / 1000)}${secure}`;
}

export function clearRefreshCookieHeader(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${REFRESH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/v1/auth; Max-Age=0${secure}`;
}

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) {
    return null;
  }
  for (const part of header.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}
