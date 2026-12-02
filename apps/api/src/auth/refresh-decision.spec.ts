import { refreshDecision } from './refresh-decision';

const now = new Date('2026-12-02T12:00:00.000Z');

describe('refreshDecision', () => {
  it('treats a missing token as missing', () => {
    expect(refreshDecision(null, now)).toBe('missing');
  });

  it('treats a revoked or replaced token as reuse', () => {
    expect(
      refreshDecision({ revokedAt: now, replacedById: null, expiresAt: new Date(now.getTime() + 1000) }, now),
    ).toBe('reuse');
    expect(
      refreshDecision(
        { revokedAt: null, replacedById: 'next', expiresAt: new Date(now.getTime() + 1000) },
        now,
      ),
    ).toBe('reuse');
  });

  it('treats an expired unused token as expired', () => {
    expect(
      refreshDecision({ revokedAt: null, replacedById: null, expiresAt: now }, now),
    ).toBe('expired');
  });

  it('accepts a live token', () => {
    expect(
      refreshDecision(
        { revokedAt: null, replacedById: null, expiresAt: new Date(now.getTime() + 1000) },
        now,
      ),
    ).toBe('ok');
  });
});
