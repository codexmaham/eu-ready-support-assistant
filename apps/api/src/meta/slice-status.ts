/**
 * Wire contract for GET /v1/meta.
 * `capabilities` are all false on purpose. Slice 1 must not look like the
 * later product is already running.
 */
export const sliceStatus = {
  name: 'eu-ready-support-assistant',
  status: 'in_progress' as const,
  slice: 1,
  description:
    'Portfolio practice. Slice 1 exposes health, readiness, and the database schema. It does not answer questions.',
  capabilities: {
    ask: false,
    retrieval: false,
    embeddings: false,
    auth: false,
    piiRedaction: false,
    erasure: false,
    tracing: false,
    eval: false,
  },
  routes: {
    live: ['GET /health', 'GET /ready', 'GET /v1/meta'],
    planned: ['POST /v1/documents', 'POST /v1/ask', 'POST /v1/privacy/erasure'],
  },
};
