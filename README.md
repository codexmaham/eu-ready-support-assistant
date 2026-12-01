# EU-ready Support Assistant

**In progress. Portfolio practice. Not a production deployment.**

A help-desk shell for a **fictional** EU SaaS. Staff will eventually ask questions, and answers will have to come from retrieved synthetic demo documents, with citations. Personal data would be redacted before any model call. A person would be able to ask for full erasure, including embeddings. Traces would record cost and latency. An eval suite would gate CI.

None of that product behavior exists yet. Slice 1 is the running system around it: a web shell, an API, PostgreSQL with pgvector, and the checks that keep the boundary honest.

This is portfolio practice by **Syeda Maham Fatima** (Full Stack AI Engineer, Lahore). It is not a client engagement, not a company product, and it is not in production. The documents, if any are added later, are synthetic. There are no customers.

## What works in slice 1

- `apps/web` — Next.js 15 App Router, TypeScript, Tailwind, shadcn/ui. An overview labeled **In progress**, and a chat shell with no messages and a disabled composer.
- The chat shell and the overview ask the API whether it is up. The browser calls a Next.js route; that route calls the API. The page shows **API reachable** only when `/health`, `/ready`, and `/v1/meta` all return 200. If the API is down, the page says so. Nothing pretends a message was sent.
- `apps/api` — NestJS, TypeScript. Separate modules for config, Prisma, health, and the versioned meta route. Env is validated with class-validator. JSON logs (pino), an `x-request-id` on every response, and one error shape for failed requests.
- `GET /health` — process is up. `GET /ready` — Postgres answers `SELECT 1`. `GET /v1/meta` — slice number and a capability map that is entirely false.
- PostgreSQL 16 with the pgvector extension, brought up by Docker Compose. Prisma schema for `User`, `Document`, and `Chunk`. `Chunk.embedding` is `vector(1536)`, nullable, and unused. `document_id` is the lineage key: deleting a document cascades to its chunks. Redis is in Compose for a later rate-limit slice. The API does not connect to it.
- Jest and Supertest against that database: health, readiness (including a forced database failure), the meta contract, the error envelope, and a schema check that writes a document and chunk and then deletes them.
- GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, and those tests against a `pgvector/pgvector:pg16` service container.

## What does not work

Do not treat any of these as available:

- No question answering, no retrieval, no citations.
- No language model calls, no embeddings written, no document ingest.
- No sign-in UI, no JWT, no OAuth, no rate limit.
- No PII redaction, no erasure API, no audit log.
- No tracing, no cost or latency product metrics, no eval suite, no Playwright run, no cloud deploy.

`GET /v1/meta` lists planned routes under `routes.planned`. They are not implemented. Calling them returns 404.

## Architecture

```mermaid
flowchart LR
  browser[Browser]
  web["apps/web · Next.js"]
  api["apps/api · NestJS"]
  pg["PostgreSQL 16 + pgvector"]
  redis["Redis · not connected"]

  browser -->|"pages and /api/upstream-health"| web
  web -->|"GET /health, /ready, /v1/meta"| api
  api --> pg
```

Probes stay unversioned so a process manager can call them without a version prefix. Product routes live under `/v1`.

There is no shared package. The web and the API exchange one small JSON status document, and that contract is still the only one. A types package can wait until ingest and ask exist.

Prisma ORM is **6.19**. Nest 12 ships ESM, and the Jest setup Nest tests for a CommonJS app is what this repo uses. Prisma 7's client is ESM-first and wants a driver adapter; moving there is a module-system change, not part of this slice. Node.js **24.9 or newer** is required. Jest 30 only loads Nest's ESM through `require(esm)` from that version up.

An HNSW index is not created. Prisma cannot model it, so a hand-written index would show up as migration drift. Add it in the migration that first stores vectors.

## Run locally

Requirements: Node.js 24.9+, pnpm 10, Docker with Compose.

```bash
cp .env.example apps/api/.env
cp .env.example apps/web/.env.local
docker compose up -d
pnpm install
pnpm db:migrate
pnpm dev
```

- Web: http://127.0.0.1:43123
- API liveness: http://127.0.0.1:43110/health
- API readiness: http://127.0.0.1:43110/ready

`docker compose up -d` starts Postgres on `127.0.0.1:54329` and Redis on `127.0.0.1:63799`. The API and the web app run on the host, not in Compose. `pnpm db:migrate` applies `apps/api/prisma/migrations` with `prisma migrate deploy`.

The database user and password in `.env.example` match Compose. They are local demo values, not secrets, and they must not be reused anywhere else. `.env` files are gitignored.

`pnpm install` generates the Prisma client from the API package. If a client import fails after a partial install, run `pnpm db:generate`.

Stop the data stores with `docker compose down`. Add `-v` only if you mean to delete the local database volume.

## Test

With Compose up and migrations applied:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm test` is Jest in `apps/api`. It uses `DATABASE_URL` from the environment, then `apps/api/.env`, and otherwise `postgresql://esa:esa_local_dev@127.0.0.1:54329/esa`. CI sets the same credentials against Postgres on port 5432 inside the workflow service container, then runs the same three commands after `pnpm db:generate` and `pnpm db:migrate`.

There is no coverage badge. The workflow file is the check.

## Later slices

These are a map, not a claim that the work is scheduled or staffed.

| Slice | Adds | Status |
| --- | --- | --- |
| 1 | Web shell, API, Postgres + pgvector schema, health and readiness, tests, CI | This repository |
| 2 | Ingest synthetic demo docs, chunk, embed, ask with citations only from retrieved chunks | Not started |
| 3 | JWT and OAuth2, rate limits | Not started |
| 4 | PII redaction before any model call, erasure of a person including embeddings, audit log | Not started |
| 5 | Tracing for cost and latency, eval suite as a CI gate | Not started |
| 6 | Playwright | Not started |
| 7 | Optional thin cloud deploy | Not started |

## Layout

```
apps/web          Next.js 15
apps/api          NestJS, Prisma schema and migrations
docker-compose.yml
.github/workflows/ci.yml
.env.example
```

## License

MIT. See [LICENSE](LICENSE).
