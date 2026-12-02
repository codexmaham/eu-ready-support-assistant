export const AUDIT_ACTIONS = [
  'auth.sign_up',
  'auth.sign_in',
  'auth.sign_in_failed',
  'document.uploaded',
  'document.deleted',
  'document.erased',
  'privacy.erasure_requested',
  'privacy.erasure_completed',
  'privacy.erasure_failed',
  'privacy.export',
  'member.role_changed',
  'workspace.settings_changed',
  'retention.purged',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditActorType = 'user' | 'system' | 'anonymous';

/** Metadata must be ids, enums, booleans, and counts. Never free text from a person. */
export type AuditMetadata = Record<string, string | number | boolean | null | string[]>;

export type AuditEntry = {
  action: AuditAction;
  actorType: AuditActorType;
  actorUserId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  workspaceId?: string | null;
  metadata?: AuditMetadata;
};
