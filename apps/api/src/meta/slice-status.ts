/**
 * Wire contract for GET /v1/meta.
 * Slice 4 turns on PII redaction, erasure, export, retention, and the audit log.
 * Tracing and eval stay off on purpose.
 * `oauth.github` is filled in by the controller from the environment.
 */
export const sliceStatus = {
  name: 'eu-ready-support-assistant',
  status: 'in_progress' as const,
  slice: 4,
  description:
    'Portfolio practice. Slice 4 adds PII redaction before embedding and logging, document and user erasure, data export, ask history retention, and an append-only audit log. Not a legal compliance claim.',
  capabilities: {
    ask: true,
    retrieval: true,
    embeddings: true,
    auth: true,
    piiRedaction: true,
    erasure: true,
    dataExport: true,
    retention: true,
    auditLog: true,
    tracing: false,
    eval: false,
  },
  routes: {
    live: [
      'GET /health',
      'GET /ready',
      'GET /v1/meta',
      'POST /v1/auth/sign-up',
      'POST /v1/auth/sign-in',
      'POST /v1/auth/refresh',
      'POST /v1/auth/sign-out',
      'GET /v1/auth/me',
      'GET /v1/auth/oauth/github',
      'GET /v1/auth/oauth/github/callback',
      'GET /v1/documents',
      'GET /v1/documents/:id',
      'POST /v1/documents',
      'DELETE /v1/documents/:id',
      'POST /v1/documents/:id/erase',
      'POST /v1/ask',
      'GET /v1/privacy/export',
      'POST /v1/privacy/erasure',
      'POST /v1/privacy/erasure/users/:id',
      'GET /v1/privacy/erasure/:id',
      'GET /v1/audit',
      'GET /v1/workspace',
      'PATCH /v1/workspace/settings',
      'GET /v1/workspace/members',
      'PATCH /v1/workspace/members/:id/role',
    ],
    planned: [],
  },
};
