export type AccessRole = 'ADMIN' | 'MEMBER';

export type AccessClaims = {
  sub: string;
  email: string;
  role: AccessRole;
  workspaceId: string;
};

export type PublicUser = {
  id: string;
  email: string;
  displayName: string;
  role: AccessRole;
  workspaceId: string;
};
