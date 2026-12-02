export const PRIVACY_QUEUE = 'privacy';

export const ERASURE_JOB = 'erasure';
export const RETENTION_JOB = 'retention';
export const RETENTION_SCHEDULER_ID = 'retention-sweep';

export const DEFAULT_ASK_HISTORY_RETENTION_DAYS = 30;
export const DEFAULT_RETENTION_SWEEP_EVERY_MS = 60 * 60 * 1000;

export type PrivacyJob = { kind: 'erasure'; requestId: string } | { kind: 'retention' };
