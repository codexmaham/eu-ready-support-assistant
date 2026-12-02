import type { AccessClaims } from '../auth/access-claims';

declare global {
  namespace Express {
    interface Request {
      id?: string;
      user?: AccessClaims;
    }
  }
}

export {};
