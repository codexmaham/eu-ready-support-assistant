/**
 * Wire contract for GET /v1/meta.
 * `capabilities` are all false on purpose. Slice 1 must not look like the
 * later product is already running.
 */
export const sliceStatus = {
  name: 'eu-ready-support-assistant',
  status: 'in_progress' as const,
  slice: 2,
  description:
    'Portfolio practice. Slice 2 ingests synthetic demo documents, embeds them locally, and answers only from retrieved chunks. There is no sign-in, no PII redaction, and no erasure.',
  capabilities: {
    ask: true,
    retrieval: true,
    embeddings: true,
    auth: false,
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
      'GET /v1/documents',
      'GET /v1/documents/:id',
      'POST /v1/documents',
      'POST /v1/ask',
    ],
    planned: ['POST /v1/privacy/erasure'],
  },
};
