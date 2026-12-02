export type RefreshRow = {
  revokedAt: Date | null;
  replacedById: string | null;
  expiresAt: Date;
};

export type RefreshDecision = 'missing' | 'reuse' | 'expired' | 'ok';

/** A revoked or already-replaced token is reuse. That revokes the whole family. */
export function refreshDecision(row: RefreshRow | null, now: Date): RefreshDecision {
  if (!row) {
    return 'missing';
  }
  if (row.revokedAt || row.replacedById) {
    return 'reuse';
  }
  if (row.expiresAt.getTime() <= now.getTime()) {
    return 'expired';
  }
  return 'ok';
}
