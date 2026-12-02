# EU-ready Support Assistant

**In progress. Portfolio practice. Not a production deployment.**

A help desk for **Harborleaf**, a fictional EU invoicing SaaS. Staff can ingest synthetic help-center articles, and ask questions that are answered only from the chunks that retrieval actually returned. Personal data is not redacted. A person cannot yet ask for erasure. Traces do not record cost or latency. An eval suite does not gate CI.

This is portfolio practice by **Syeda Maham Fatima** (Full Stack AI Engineer, Lahore). It is not a client engagement, not a company product, and it is not in production. Harborleaf is not a real company. The documents in `content/demo-docs` are synthetic. There are no customers.

## What works

Slice 1 still works: the Next.js shell, NestJS API, Postgres with pgvector, health and readiness, the error envelope, and CI.

Slice 2 adds the path below. It is what the code does, not a roadmap item.

- `POST /v1/documents` accepts markdown or text as JSON (`title`, `body`, optional `sourceUri`). The body is hashed with SHA-256. Posting the same source and the same bytes again returns the existing row and does not embed it a second time. A changed body for the same source replaces that row's chunks and queues a new job.
- Ingest runs as a BullMQ job on Redis. Document status is `queued`, `processing`, `ready`, or `failed`. The worker runs inside the API process.
- Chunking is deterministic and heading-aware. A chunk stores `document_id`, an ordinal, the heading path, and character offsets into the original text. Windows have a fixed size and overlap and do not cross a heading.
- The default embedding provider is local [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Xenova ONNX, quantized, 384 dimensions) through Transformers.js. It does not need a paid API key. Tests do not download it; CI caches it first and then sets `EMBEDDING_ALLOW_REMOTE=false`.
- If `OPENAI_API_KEY` is set, embeddings switch to `text-embedding-3-small` at 384 dimensions and answers switch to `gpt-4o-mini`. CI does not set the key and does not call OpenAI. Vectors from the two providers are not mixed: retrieval filters on the stored model name, so changing provider means re-ingesting.
- Each chunk stores the model name and the dimension. `chunks.embedding` is `vector(384)`. A cosine HNSW index, `chunks_embedding_hnsw_idx`, is created in the slice 2 migration. Prisma cannot express `USING hnsw`; the schema declares an index with that same name so later migrations do not drop it.
- `POST /v1/ask` embeds the question and takes a pgvector cosine top-k. Chunks under the similarity threshold (0.55 by default) are dropped. If none remain, the API returns `known: false` and a fixed "I don't know" answer. It does not fill the gap with outside knowledge.
- With no API key, the answer is extractive: a label plus the retrieved chunk text. With a key, the model is told to use only those chunks. Any cited id that was not retrieved is dropped. If none of the cited ids were retrieved, the model text is discarded and the API says it does not know.
- The web app enables the composer, shows the answer, citation chips that open the source snippet, the "I don't know" state, and loading and error states. A documents page lists ingested docs and status. The in-progress banner stays.
- `GET /v1/meta` now reports `ask`, `retrieval`, and `embeddings` as true. `auth`, `piiRedaction`, `erasure`, `tracing`, and `eval` stay false.

## What does not work yet

Do not treat any of these as available:

- No sign-in UI, no JWT, no OAuth, no rate limit. Anyone who can reach the API can ingest and ask.
- No PII redaction before a model call. That is slice 4. Do not send real personal data to this demo, including if you set an OpenAI key.
- No erasure API, no audit log. Deleting a document row still cascades to its chunks, which is the lineage hook, but there is no erasure request flow.
- No tracing, no cost or latency product metrics, no eval suite, no Playwright run, no cloud deploy.
- `GET /ready` checks Postgres only. It does not check Redis. If Redis is down, ingest fails and readiness can still say ok.
- The OpenAI path is implemented and untested against a live key in CI.

`GET /v1/meta` lists `POST /v1/privacy/erasure` under `routes.planned`. It is not implemented. Calling it returns 404.

## Architecture

```mermaid
flowchart LR
  browser[Browser]
  web["apps/web · Next.js"]
  api["apps/api · NestJS"]
  redis["Redis · BullMQ"]
  pg["PostgreSQL 16 + pgvector"]
  model["Local MiniLM ONNX"]

  browser --> web
  web -->|"POST /v1/documents, POST /v1/ask"| api
  api -->|"ingest jobs"| redis
  api -->|"embed question and chunks"| model
  api -->|"chunks and cosine search"| pg
```

The BullMQ worker runs in the API process. It is not a separate service. Probes stay unversioned. Product routes live under `/v1`.

There is still no shared types package. The web server proxies ask and the document list to the API. The browser does not call the API origin directly.

Prisma ORM is **6.19**. Nest 12 ships ESM, and the Jest setup Nest tests for a CommonJS app is what this repo uses. Prisma 7's client is ESM-first and wants a driver adapter; moving there is a module-system change, not part of this slice. Node.js **24.9 or newer** is required. Jest 30 only loads Nest's ESM through `require(esm)` from that version up.

## Run locally

Requirements: Node.js 24.9+, pnpm 10, Docker with Compose.

```bash
cp .env.example apps/api/.env
cp .env.example apps/web/.env.local
docker compose up -d
pnpm install
pnpm db:migrate
pnpm embeddings:prefetch
pnpm dev
```

In another shell, after the API is listening:

```bash
pnpm seed
curl -s http://127.0.0.1:43110/v1/ask \
  -H 'content-type: application/json' \
  -d '{"question":"How does a Harborleaf owner reset a staff password?"}'
```

- Web: http://127.0.0.1:43123
- Ask page: http://127.0.0.1:43123/chat
- Documents: http://127.0.0.1:43123/documents
- API liveness: http://127.0.0.1:43110/health
- API readiness: http://127.0.0.1:43110/ready

`docker compose up -d` starts Postgres on `127.0.0.1:54329` and Redis on `127.0.0.1:63799`. The API and the web app run on the host, not in Compose. `pnpm db:migrate` applies `apps/api/prisma/migrations` with `prisma migrate deploy`. `pnpm seed` posts the eight Harborleaf articles and waits until each one is `ready`.

`pnpm embeddings:prefetch` downloads the quantized MiniLM weights into `apps/api/.cache/transformers` (gitignored). The first ask also loads that model into the API process, which takes longer than later asks.

The database user and password in `.env.example` match Compose. They are local demo values, not secrets, and they must not be reused anywhere else. `.env` files are gitignored. Leave `OPENAI_API_KEY` empty unless you intend to call OpenAI and re-ingest afterwards.

Stop the data stores with `docker compose down`. Add `-v` only if you mean to delete the local database volume.

## Test

With Compose up (or any Postgres with pgvector, plus Redis) and migrations applied:

```bash
pnpm embeddings:prefetch
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm test` is Jest in `apps/api`. It uses `DATABASE_URL` and `REDIS_URL` from the environment, then `apps/api/.env`, and otherwise the Compose ports in `.env.example`. The test process forces `EMBEDDING_ALLOW_REMOTE=false` and unsets `OPENAI_API_KEY`. CI sets the same database credentials against Postgres and Redis on port 5432 and 6379 inside workflow service containers, prefetches the model with network allowed, then runs lint, typecheck, and tests with download disabled.

Unit tests cover the chunker and citation checks, including dropping a model-cited id that was not retrieved. Supertest covers ingest through ready, a cited answer, an out-of-scope question, and the slice 1 probes.

There is no coverage badge. The workflow file is the check.

## Later slices

These are a map, not a claim that the work is scheduled or staffed.

| Slice | Adds | Status |
| --- | --- | --- |
| 1 | Web shell, API, Postgres + pgvector schema, health and readiness, tests, CI | In this repository |
| 2 | Ingest synthetic demo docs, chunk, embed, ask with citations only from retrieved chunks | In this repository, for the behavior described above |
| 3 | JWT and OAuth2, rate limits | Not started |
| 4 | PII redaction before any model call, erasure of a person including embeddings, audit log | Not started |
| 5 | Tracing for cost and latency, eval suite as a CI gate | Not started |
| 6 | Playwright | Not started |
| 7 | Optional thin cloud deploy | Not started |

## Layout

```
apps/web                 Next.js 15
apps/api                 NestJS, Prisma schema and migrations
content/demo-docs        Fictional Harborleaf help-center articles
docker-compose.yml
.github/workflows/ci.yml
.env.example
```

## License

MIT. See [LICENSE](LICENSE). The local embedding weights are the Apache-2.0 all-MiniLM-L6-v2 model, downloaded when you prefetch them, not vendored in git.
