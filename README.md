# EU-ready Support Assistant

**In progress. Portfolio practice. Not a production deployment.**

A help desk for **Harborleaf**, a fictional EU invoicing SaaS. Staff can ingest synthetic help-center articles, and ask questions that are answered only from the chunks that retrieval actually returned. Slice 4 adds pattern-based PII redaction of questions, document and account erasure, a JSON data export, ask history retention, and an append-only audit log. This is privacy engineering practice, **not a legal or GDPR-certified compliance claim**. Traces do not record cost or latency. An eval suite does not gate CI.

This is portfolio practice by **Syeda Maham Fatima** (Full Stack AI Engineer, Lahore). It is not a client engagement, not a company product, and it is not in production. Harborleaf is not a real company. The documents in `content/demo-docs` are synthetic. There are no customers.

## What works

Slice 1 still works: the Next.js shell, NestJS API, Postgres with pgvector, health and readiness, the error envelope, and CI.

Slice 2 still does the ingest and ask path below. Slice 3 puts a sign-in in front of it. Slice 4 adds the privacy features in [Privacy design](#privacy-design).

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
- `GET /v1/meta` reports `ask`, `retrieval`, `embeddings`, `auth`, `piiRedaction`, `erasure`, `dataExport`, `retention`, and `auditLog` as true. `tracing` and `eval` stay false.
- Slice 4 routes: `POST /v1/documents/:id/erase`, `GET /v1/privacy/export`, `POST /v1/privacy/erasure`, `POST /v1/privacy/erasure/users/:id`, `GET /v1/privacy/erasure/:id`, `GET /v1/audit`, `GET /v1/workspace`, `PATCH /v1/workspace/settings`, `GET /v1/workspace/members`, and `PATCH /v1/workspace/members/:id/role`.
- The web app shows a "Redacted" note on an answer with the text that was actually sent, has a Privacy page (download my data, erase my account with a receipt), an admin-only Audit log page, an "Erase permanently" action next to the soft "Delete" on documents, and an admin toggle for ingest redaction.

## Privacy design

Portfolio practice. It shows how the pieces fit; it is **not legal advice, not a GDPR certification, and not a claim that this app is compliant with anything**. Do not put real personal data into the demo.

### What is redacted

`apps/api/src/privacy/pii` is a small rule-based detector set. No paid API and no ML model.

| Placeholder | Detector |
| --- | --- |
| `[EMAIL_n]` | Practical address shape with a dotted domain and a 2+ letter TLD |
| `[PHONE_n]` | `+` or `00` international numbers (8 to 15 digits), and EU national numbers with a leading `0` (9 to 12 digits). National or `00` numbers right after words like "order", "invoice", "ref", "ticket", or `#` are treated as references. Dates are skipped |
| `[IBAN_n]` | Known country code, the exact length for that country, and the ISO 13616 mod-97 checksum. Compact or space-grouped |
| `[CARD_n]` | 13 to 19 digits (contiguous, 4-4-4-4 with one separator, or 4-6-5), a 2 to 6 network prefix, and a Luhn check |
| `[IP_n]` | IPv4 with octets up to 255, and IPv6 validated with Node's `net.isIPv6`. Version strings and clock times are skipped |
| `[NAME_n]` | Only after an explicit cue: "my name is", "name:", "regards," and similar. Capitalized words without a cue are never guessed |

The same value gets the same placeholder within one text. The value-to-placeholder map is not returned or stored, so this app cannot reverse a redacted question.

Where it runs:

- **Questions, always.** `POST /v1/ask` redacts first. Only the redacted text is embedded, sent to OpenAI (if a key is set), stored in ask history, and returned in `redaction.question`. The response also has `redaction.applied` and per-type counts. A Supertest spies on the embedder and on `fetch` to OpenAI and checks that neither sees a raw value.
- **Documents, opt-in per workspace.** An admin can turn on `redactDocumentsOnIngest` (`PATCH /v1/workspace/settings`). Then the title and body are redacted before they are stored, chunked, and embedded. It is off by default because the demo corpus is synthetic help text.
- **Logs, as a backstop.** Request logs drop query strings. Pino censors `question`, `body`, `email`, `password`, `authorization`, and `cookie` keys, and every serialized line goes through the email, IBAN, and card detectors before it is written. Call sites log counts and ids, not text. A unit test and the e2e test capture real log lines and check them.

### Known gaps

- Pattern matching misses things: names without a cue, street addresses, national ID numbers, dates of birth, misspelled or obfuscated emails, phone numbers in unusual layouts, and anything written in a way the rules do not expect. It also has false positives, for example a 10 to 12 digit reference that starts with `0` and is not preceded by a reference word.
- Ingest redaction is off by default, and turning it on does not rewrite documents that are already stored. Erase and re-upload them.
- The log backstop only covers emails, IBANs, and cards; phones, IPs, and names on a log line rely on call sites not logging them. The API logs no client IP addresses, but a reverse proxy in front of it would.
- Audit rows keep the actor's and target's user id after erasure. That is a random UUID with no email or name left behind, so it is pseudonymous, not anonymous. Erasure requests keep the subject's UUID for the same reason (proof that the request was done).
- Redis may still hold BullMQ job records with document and request ids (not text) until BullMQ trims them. Postgres backups and WAL, if you had any, are out of scope.
- Workspaces created at sign-up are named after the person. If others remain in the workspace, erasure renames it only when the name still matches that pattern.

### Erasure, separate from soft delete

- `DELETE /v1/documents/:id` is still the slice 3 **soft delete**: it sets `deleted_at`, retrieval ignores the row, and chunks and vectors stay in Postgres.
- `POST /v1/documents/:id/erase` (admin) is **hard erasure**: it deletes the document row in a transaction, chunks and their `vector(384)` embeddings go with it through `ON DELETE CASCADE`, and any queued ingest job is removed. It works on a soft-deleted document too. The response is a receipt with chunk and embedding counts and `chunksRemaining`, which is counted by SQL after the delete. The e2e test checks the counts in SQL before and after.
- `POST /v1/privacy/erasure` (self) or `POST /v1/privacy/erasure/users/:id` (admin, same workspace) creates an erasure request and returns `202` with a one-time `receiptToken`. A BullMQ job moves it through `requested`, `running`, and `completed` or `failed` (after three attempts). In one transaction the job deletes the user's refresh tokens, OAuth and password identities, ask history, and the documents they uploaded with their chunks and vectors (or reassigns those documents to `reassignUploadsTo`), then the user row, then writes the receipt and the audit row. If nobody else is left in the workspace, the workspace is deleted too.
- Idempotent: asking again returns the existing request; running the job again after completion returns the stored receipt and changes nothing; a failed request can be requested again under the same id. The last admin of a workspace that still has other people gets `409` until they promote someone.
- `GET /v1/privacy/erasure/:id` with header `x-erasure-receipt-token` returns status and receipt. It needs the token, not a session, because the account is gone. The receipt has ids and counts, no email or name.
- Access tokens are still JWTs, but slice 4 reloads the user on every request, so an erased user's token stops working at once and a role change applies on the next request.

### Export and retention

- `GET /v1/privacy/export` returns the signed-in person's own data as a JSON download: profile, workspace, identities, session dates, ask history (redacted), uploaded document metadata, erasure requests, and audit events about them. No password hash, token hashes, or other people's rows. The export itself is audited.
- Ask history keeps only the redacted question, a redaction count, whether the answer was known, and cited document ids. A BullMQ job scheduler (`RETENTION_SWEEP_EVERY_MS`, hourly by default) deletes rows older than `ASK_HISTORY_RETENTION_DAYS` (30 by default), plus refresh tokens expired more than a day ago and expired OAuth transactions.

### Audit log

- `audit_events` stores actor type and user id, action, target type and id, workspace, request id, timestamp, and small metadata (ids, enums, counts). No emails, names, IPs, or question text.
- Actions: `auth.sign_up`, `auth.sign_in`, `auth.sign_in_failed`, `document.uploaded`, `document.deleted`, `document.erased`, `privacy.erasure_requested`, `privacy.erasure_completed`, `privacy.erasure_failed`, `privacy.export`, `member.role_changed`, `workspace.settings_changed`, `retention.purged`. A failed sign-in for an unknown email is stored with no target and no workspace, so nobody sees it in the UI.
- `GET /v1/audit` is admin-only (members get `403`), scoped to the caller's workspace, newest first, cursor-paginated (`limit` up to 100, `cursor` = last id).
- Append-only twice over: the app's `AuditService` has no update or delete, and a Postgres trigger rejects `UPDATE`, `DELETE`, and `TRUNCATE` on the table. The e2e test tries all three. A database superuser can still disable the trigger; this is tamper-resistance against the app, not a WORM store.

## What does not work yet

Do not treat any of these as available:

- Redaction is rule-based and incomplete. See [Known gaps](#known-gaps). Do not send real personal data to this demo, including if you set an OpenAI key.
- Nothing here is a legal or GDPR compliance claim. There is no DPA, no records of processing, no DPIA, and no data residency control.
- No tracing, no cost or latency product metrics, no eval suite, no Playwright run, no cloud deploy.
- No invite flow, so the role-change endpoint is only reachable for users moved into a workspace by hand (the tests do this through Prisma).
- The OpenAI path and the real GitHub token exchange are implemented and not called in CI. The privacy e2e test stubs `fetch` for OpenAI only to check what would be sent.
- There is no invite flow. A member in the same workspace as an admin exists as a role the guard enforces; the seed script only creates the demo admin.


## Architecture

```mermaid
flowchart LR
  browser[Browser]
  web["apps/web · Next.js"]
  subgraph api["apps/api · NestJS"]
    redact["PII redaction"]
    ask["Ask + retrieval"]
    privacy["Erasure, export, retention"]
    audit["Audit service (insert only)"]
    workers["BullMQ workers: ingest, privacy"]
  end
  redis["Redis · queues, job scheduler, rate limits"]
  pg["PostgreSQL 16 + pgvector · audit_events trigger"]
  model["Local MiniLM ONNX"]
  llm["OpenAI (only if a key is set)"]
  logs["Pino logs · scrubbed"]

  browser -->|"httpOnly cookies, no localStorage"| web
  web -->|"Bearer access token"| redact
  redact -->|"redacted question only"| ask
  ask -->|"embed redacted text"| model
  ask -.->|"redacted text + chunks"| llm
  ask -->|"redacted ask history"| pg
  privacy -->|"erasure and retention jobs"| redis
  redis --> workers
  workers -->|"delete rows, chunks, vectors"| pg
  audit -->|"append-only rows"| pg
  api --> logs
```

The BullMQ workers run in the API process. They are not a separate service. Probes stay unversioned. Product routes live under `/v1`.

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

Slice 4 adds unit tests per PII detector (true positives, and false positives such as order numbers, invoice ids, dates, uuids, version strings, and Luhn failures), the redaction merge, and the log backstop. `test/privacy.e2e-spec.ts` checks that a question full of PII reaches the embedder and a stubbed OpenAI call only in redacted form and that captured log lines are clean; that ingest redaction follows the workspace setting; that soft delete keeps chunks while erasure removes the document, chunks, and vectors (checked in SQL); that a user erasure job completes, deletes the data, returns a receipt without PII, and is a no-op when run again; reassignment, the last-admin guard, and solo-workspace deletion; that export has only the caller's data and no secrets; that audit rows are written without PII, paginate, return `403` to members, stay inside their workspace, and cannot be updated, deleted, or truncated; and that the retention purge and job scheduler work.

The local embedder runs ONNX Runtime with one thread. With the default thread pool, the same text sometimes produced a different vector on an 8-core Linux box, which made retrieval scores flaky. One thread is deterministic.

There is no coverage badge. The workflow file is the check.

## Later slices

These are a map, not a claim that the work is scheduled or staffed.

| Slice | Adds | Status |
| --- | --- | --- |
| 1 | Web shell, API, Postgres + pgvector schema, health and readiness, tests, CI | In this repository |
| 2 | Ingest synthetic demo docs, chunk, embed, ask with citations only from retrieved chunks | In this repository |
| 3 | Email and password sign-in, optional GitHub OAuth, workspace roles, Redis rate limits | In this repository, for the behavior described above |
| 4 | PII redaction before embedding, model call, storage, and logs; document and account erasure including embeddings; export; retention; audit log | In this repository, for the behavior described above. Not a compliance claim |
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
