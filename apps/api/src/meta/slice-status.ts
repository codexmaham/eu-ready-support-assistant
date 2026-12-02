/**
 * Wire contract for GET /v1/meta.
 * auth is on. PII redaction, erasure, tracing, and eval stay off on purpose.
 * `oauth.github` is filled in by the controller from the environment.
 */
export const sliceStatus = {
  name: 'eu-ready-support-assistant',
  status: 'in_progress' as const,
  slice: 3,
  description:
    'Portfolio practice. Slice 3 adds sign-in, workspace isolation, and rate limits. Answers still come only from retrieved demo chunks. There is no PII redaction and no erasure.',
  capabilities: {
    ask: true,
    retrieval: true,
    embeddings: true,
    auth: true,
    piiRedaction: false,
    erasure: false,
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
      'POST /v1/ask',
    ],
    planned: ['POST /v1/privacy/erasure'],
  },
};
