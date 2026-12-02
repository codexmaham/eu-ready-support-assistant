import { Injectable } from '@nestjs/common';

export type GithubProfile = {
  providerUserId: string;
  email: string;
  login: string;
};

export const GITHUB_OAUTH = Symbol('GITHUB_OAUTH');

export interface GithubOAuth {
  enabled(): boolean;
  authorizationUrl(input: { state: string; codeChallenge: string }): string;
  exchange(input: { code: string; codeVerifier: string }): Promise<GithubProfile>;
}

@Injectable()
export class GithubOAuthClient implements GithubOAuth {
  enabled(): boolean {
    return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
  }

  authorizationUrl(input: { state: string; codeChallenge: string }): string {
    const clientId = process.env.GITHUB_CLIENT_ID ?? '';
    const redirect = redirectUri();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirect,
      scope: 'read:user user:email',
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  }

  async exchange(input: { code: string; codeVerifier: string }): Promise<GithubProfile> {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new Error('GitHub OAuth is not configured');
    }
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code: input.code,
        redirect_uri: redirectUri(),
        code_verifier: input.codeVerifier,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!tokenResponse.ok) {
      throw new Error(`GitHub token exchange failed with HTTP ${tokenResponse.status}`);
    }
    const tokenPayload = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenPayload.access_token) {
      throw new Error('GitHub token exchange returned no access token');
    }
    const userResponse = await fetch('https://api.github.com/user', {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${tokenPayload.access_token}`,
        'user-agent': 'eu-ready-support-assistant',
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!userResponse.ok) {
      throw new Error(`GitHub user lookup failed with HTTP ${userResponse.status}`);
    }
    const user = (await userResponse.json()) as { id?: number; login?: string; email?: string | null };
    const email = user.email ?? (await this.primaryEmail(tokenPayload.access_token));
    if (!email || user.id === undefined || !user.login) {
      throw new Error('GitHub account has no email address');
    }
    return { providerUserId: String(user.id), email, login: user.login };
  }

  private async primaryEmail(accessToken: string): Promise<string | null> {
    const response = await fetch('https://api.github.com/user/emails', {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${accessToken}`,
        'user-agent': 'eu-ready-support-assistant',
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      return null;
    }
    const emails = (await response.json()) as Array<{ email?: string; primary?: boolean; verified?: boolean }>;
    const primary = emails.find((entry) => entry.primary && entry.verified && entry.email);
    return primary?.email ?? emails.find((entry) => entry.verified && entry.email)?.email ?? null;
  }
}

function redirectUri(): string {
  if (process.env.GITHUB_REDIRECT_URI) {
    return process.env.GITHUB_REDIRECT_URI;
  }
  const origin = (process.env.WEB_ORIGINS ?? 'http://127.0.0.1:43123').split(',')[0]?.trim();
  return `${origin}/api/auth/oauth/github/callback`;
}
