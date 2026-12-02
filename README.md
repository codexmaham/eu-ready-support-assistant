# EU-ready Support Assistant

**In progress. Portfolio practice. Not a production deployment.**

A help desk for **Harborleaf**, a fictional EU invoicing SaaS. Staff can ingest synthetic help-center articles, and ask questions that are answered only from the chunks that retrieval actually returned. Personal data is not redacted. A person cannot yet ask for erasure. Traces do not record cost or latency. An eval suite does not gate CI.

This is portfolio practice by **Syeda Maham Fatima** (Full Stack AI Engineer, Lahore). It is not a client engagement, not a company product, and it is not in production. Harborleaf is not a real company. The documents in `content/demo-docs` are synthetic. There are no customers.

## What works

Slice 1 still works: the Next.js shell, NestJS API, Postgres with pgvector, health and readiness, the error envelope, and CI.

Slice 2 still does the ingest and ask path below. Slice 3 puts a sign-in in front of it.

- Email and password sign-up and sign-in. Passwords are hashed with argon2id. Wrong email and wrong password return the same message. A new account is an admin of a new empty workspace.
- Access tokens are JWTs that last 15 minutes. Refresh tokens are random, stored only as a SHA-256 hash, and rotate on use. Presenting a refresh token that was already rotated or revoked revokes that token's family. Logout revokes the presented refresh token.
- The API sets the refresh token as an httpOnly `SameSite=Lax` cookie on `/v1/auth`. `Secure` is set when `NODE_ENV=production` (local demo is HTTP, so the cookie is not marked Secure there). The web app copies that cookie onto its own origin and keeps the access token in a separate httpOnly cookie. Neither token is written to localStorage.
- Cookie-changing web routes reject a browser `Origin` that is not the configured web origin. That is the CSRF check for the cookie session. SameSite=Lax already blocks cross-site POSTs from other sites.
- GitHub OAuth (authorization code, `state`, and PKCE) runs only when `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` are set. Otherwise the button is hidden and `GET /v1/meta` reports `oauth.github: false`. CI tests the callback with a fake GitHub client and does not call GitHub.
- Admins can upload and delete documents. Any signed-in user can ask and list documents in their own workspace. Retrieval SQL filters on `workspace_id`. A member who posts a document gets 403.
- Sign-in is rate limited per IP and per email. Ask is rate limited per user. Ingest is rate limited per user. The limiter is a Redis sorted-set window. Over the limit, the API returns 429, the usual error JSON, and `Retry-After`.
- `GET /ready` checks Postgres and Redis. Helmet sets the API security headers. CORS allows only `WEB_ORIGINS` and credentials.
- `POST /v1/documents` accepts markdown or text as JSON (`title`, `body`, optional `sourceUri`). The body is hashed with SHA-256. Posting the same source and the same bytes again, in the same workspace, returns the existing row and does not embed it a second time.
- Ingest runs as a BullMQ job on Redis. Document status is `queued`, `processing`, `ready`, or `failed`. The worker runs inside the API process.
- Chunking is deterministic and heading-aware. A chunk stores `document_id`, an ordinal, the heading path, and character offsets into the original text. Windows have a fixed size and overlap and do not cross a heading.
- The default embedding provider is local [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Xenova ONNX, quantized, 384 dimensions) through Transformers.js. It does not need a paid API key. Tests do not download it; CI caches it first and then sets `EMBEDDING_ALLOW_REMOTE=false`.
- If `OPENAI_API_KEY` is set, embeddings switch to `text-embedding-3-small` at 384 dimensions and answers switch to `gpt-4o-mini`. CI does not set the key and does not call OpenAI. Vectors from the two providers are not mixed: retrieval filters on the stored model name, so changing provider means re-ingesting.
- Each chunk stores the model name and the dimension. `chunks.embedding` is `vector(384)`. A cosine HNSW index, `chunks_embedding_hnsw_idx`, is created in the slice 2 migration. Prisma cannot express `USING hnsw`; the schema declares an index with that same name so later migrations do not drop it.
- `POST /v1/ask` embeds the question and takes a pgvector cosine top-k. Chunks under the similarity threshold (0.55 by default) are dropped. If none remain, the API returns `known: false` and a fixed "I don't know" answer. It does not fill the gap with outside knowledge.
- With no API key, the answer is extractive: a label plus the retrieved chunk text. With a key, the model is told to use only those chunks. Any cited id that was not retrieved is dropped. If none of the cited ids were retrieved, the model text is discarded and the API says it does not know.
- The web app enables the composer, shows the answer, citation chips that open the source snippet, the "I don't know" state, and loading and error states. A documents page lists ingested docs and status. The in-progress banner stays.
- `GET /v1/meta` reports `ask`, `retrieval`, `embeddings`, and `auth` as true. `piiRedaction`, `erasure`, `tracing`, and `eval` stay false.

## What does not work yet

Do not treat any of these as available:

- No PII redaction before a model call. That is slice 4. Do not send real personal data to this demo, including if you set an OpenAI key.
- No erasure API and no audit log. An admin can soft-delete a document in their workspace. That is not a person's erasure request, and it does not wipe embeddings by identity.
- No tracing, no cost or latency product metrics, no eval suite, no Playwright run, no cloud deploy.
- The OpenAI path and the real GitHub token exchange are implemented and not called in CI.
- There is no invite flow. A member in the same workspace as an admin exists as a role the guard enforces; the seed script only creates the demo admin.

`GET /v1/meta` lists `POST /v1/privacy/erasure` under `routes.planned`. It is not implemented. Calling it returns 404.

## Architecture

```mermaid
flowchart LR
  browser[Browser]
  web["apps/web · Next.js"]
  api["apps/api · NestJS"]
  redis["Redis · queue and limits"]
  pg["PostgreSQL 16 + pgvector"]
  model["Local MiniLM ONNX"]

  browser -->|"httpOnly cookies, no localStorage"| web
  web -->|"Bearer access token"| api
  api -->|"refresh hashes, users, workspace chunks"| pg
  api -->|"ingest jobs and rate limits"| redis
  api -->|"embed question and chunks"| model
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
# DEMO_ADMIN_EMAIL and DEMO_ADMIN_PASSWORD come from .env.example.
# They are local demo values, not a real account.
pnpm seed
# The JSON field accessToken is the short-lived bearer token. The refresh token is only a cookie.
TOKEN=$(curl -s http://127.0.0.1:43110/v1/auth/sign-in \
  -H 'content-type: application/json' \
  -d '{"email":"admin@example.com","password":"local-demo-password"}' \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.parse(s).accessToken))")
curl -s http://127.0.0.1:43110/v1/ask \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"question":"How does a Harborleaf owner reset a staff password?"}'
```

- Web: http://127.0.0.1:43123
- Sign in: http://127.0.0.1:43123/sign-in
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
| 2 | Ingest synthetic demo docs, chunk, embed, ask with citations only from retrieved chunks | In this repository |
| 3 | Email and password sign-in, optional GitHub OAuth, workspace roles, Redis rate limits | In this repository, for the behavior described above |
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
