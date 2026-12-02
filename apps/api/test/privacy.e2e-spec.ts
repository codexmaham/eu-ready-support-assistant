import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { EMBEDDING_PROVIDER } from '../src/embeddings/embedding.module';
import type { EmbeddingProvider } from '../src/embeddings/embedding-provider';
import { captureLogLines, logger } from '../src/logger/logger';
import { PrismaService } from '../src/prisma/prisma.service';
import { ErasureRunner } from '../src/privacy/erasure.runner';
import { PRIVACY_QUEUE, RETENTION_SCHEDULER_ID } from '../src/privacy/privacy.constants';
import { RetentionService } from '../src/privacy/retention.service';

jest.setTimeout(180_000);

const PASSWORD = 'local-demo-password';

const RAW_PII = {
  name: 'Anna Weber',
  email: 'anna.weber@example.com',
  phone: '+49 30 1234567',
  iban: 'DE89 3704 0044 0532 0130 00',
  card: '4111 1111 1111 1111',
  ip: '203.0.113.9',
};

type Session = { accessToken: string; userId: string; workspaceId: string; email: string };

describe('API slice 4 privacy', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let http: ReturnType<INestApplication<App>['getHttpServer']>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    http = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    logger.level = 'silent';
  });

  async function signUp(label: string): Promise<Session> {
    const email = `${label}-${randomUUID()}@example.com`;
    const response = await request(http)
      .post('/v1/auth/sign-up')
      .send({ email, password: PASSWORD, displayName: `${label} person` })
      .expect(201);
    return {
      accessToken: response.body.accessToken as string,
      userId: response.body.user.id as string,
      workspaceId: response.body.user.workspaceId as string,
      email,
    };
  }

  /** Signs up, then moves the account into `workspaceId` with `role` and signs in again. */
  async function joinWorkspace(
    label: string,
    workspaceId: string,
    role: 'ADMIN' | 'MEMBER',
  ): Promise<Session> {
    const own = await signUp(label);
    await prisma.user.update({ where: { id: own.userId }, data: { role, workspaceId } });
    const signedIn = await request(http)
      .post('/v1/auth/sign-in')
      .send({ email: own.email, password: PASSWORD })
      .expect(200);
    return { ...own, accessToken: signedIn.body.accessToken as string, workspaceId };
  }

  async function upload(session: Session, title: string, body: string): Promise<string> {
    const response = await request(http)
      .post('/v1/documents')
      .set('authorization', `Bearer ${session.accessToken}`)
      .send({ title, sourceUri: `synthetic://e2e/${randomUUID()}`, body })
      .expect(202);
    return response.body.id as string;
  }

  async function waitReady(session: Session, id: string): Promise<void> {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const response = await request(http)
        .get(`/v1/documents/${id}`)
        .set('authorization', `Bearer ${session.accessToken}`)
        .expect(200);
      if (response.body.status === 'ready') {
        return;
      }
      if (response.body.status === 'failed') {
        throw new Error(`ingest failed: ${response.body.errorMessage}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error('ingest did not become ready');
  }

  async function chunkCounts(documentId: string) {
    const rows = await prisma.$queryRaw<Array<{ chunks: bigint; vectors: bigint }>>`
      SELECT COUNT(*) AS chunks, COUNT(embedding) AS vectors
      FROM "chunks" WHERE document_id = ${documentId}::uuid
    `;
    return { chunks: Number(rows[0]?.chunks ?? 0), vectors: Number(rows[0]?.vectors ?? 0) };
  }

  async function waitForErasure(id: string, token: string) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const response = await request(http)
        .get(`/v1/privacy/erasure/${id}`)
        .set('x-erasure-receipt-token', token)
        .expect(200);
      if (response.body.status === 'completed' || response.body.status === 'failed') {
        return response.body;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error('erasure did not finish');
  }

  function expectNoRawPii(text: string) {
    for (const value of Object.values(RAW_PII)) {
      expect(text).not.toContain(value);
    }
    expect(text).not.toContain('DE89370400440532013000');
    expect(text).not.toContain('4111111111111111');
  }

  it('sends only redacted text to the embedder and the model, stores it redacted, and keeps logs clean', async () => {
    const admin = await signUp('redact');
    // Fixed text keeps the similarity score deterministic. The workspace is new, so it is isolated.
    const phrase = 'Quartz-19';
    const documentId = await upload(
      admin,
      'Staff password reset',
      `# Staff password reset\n\nA Harborleaf owner resets a staff password from the panel labeled ${phrase}. The reset code expires after 20 minutes.`,
    );
    await waitReady(admin, documentId);

    const lines: string[] = [];
    const restore = captureLogLines((line) => lines.push(line));
    logger.level = 'info';

    const embedder = app.get<EmbeddingProvider>(EMBEDDING_PROVIDER);
    const embedSpy = jest.spyOn(embedder, 'embed');
    const config = app.get(ConfigService);
    const realGet = config.get.bind(config);
    jest
      .spyOn(config, 'get')
      .mockImplementation(((key: string) =>
        key === 'OPENAI_API_KEY' ? 'sk-test-not-a-real-key' : realGet(key)) as typeof config.get);
    const llmBodies: string[] = [];
    const realFetch = globalThis.fetch;
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith('https://api.openai.com/')) {
        return realFetch(input, init);
      }
      const payload = typeof init?.body === 'string' ? init.body : '';
      llmBodies.push(payload);
      const chunkId = /\[([0-9a-f-]{36})\]/.exec(payload)?.[1] ?? 'missing';
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer: `Use the ${phrase} panel.`,
                  citationChunkIds: [chunkId],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const question = `My name is ${RAW_PII.name}, email ${RAW_PII.email}, phone ${RAW_PII.phone}, IBAN ${RAW_PII.iban}, card ${RAW_PII.card}, from ${RAW_PII.ip}. Where is the ${phrase} panel to reset a staff password?`;
    const answered = await request(http)
      .post('/v1/ask')
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({ question })
      .expect(200);
    await request(http)
      .get(`/v1/documents?email=${encodeURIComponent(RAW_PII.email)}`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    restore();
    logger.level = 'silent';

    expect(answered.body.bestScore).toBeGreaterThanOrEqual(0.55);
    expect(answered.body.mode).toBe('llm');
    expect(answered.body.known).toBe(true);
    expect(answered.body.redaction.applied).toBe(true);
    expect(answered.body.redaction.counts).toEqual({
      NAME: 1,
      EMAIL: 1,
      PHONE: 1,
      IBAN: 1,
      CARD: 1,
      IP: 1,
    });
    expect(answered.body.redaction.question).toContain('[EMAIL_1]');
    expectNoRawPii(answered.body.redaction.question as string);

    const embedded = embedSpy.mock.calls.flat(2).join('\n');
    expect(embedded).toContain('[EMAIL_1]');
    expect(embedded).toContain(phrase);
    expectNoRawPii(embedded);

    expect(llmBodies).toHaveLength(1);
    expect(llmBodies[0]).toContain('[IBAN_1]');
    expectNoRawPii(llmBodies[0] ?? '');

    const history = await prisma.askHistory.findMany({ where: { userId: admin.userId } });
    expect(history).toHaveLength(1);
    expect(history[0]?.redactionCount).toBe(6);
    expect(history[0]?.citedDocumentIds).toEqual([documentId]);
    expectNoRawPii(history[0]?.redactedQuestion ?? '');

    const logText = lines.join('');
    expect(logText).toContain('ask received');
    expect(logText).toContain('"path":"/v1/documents"');
    expectNoRawPii(logText);
  });

  it('redacts documents at ingest only when the workspace turns it on', async () => {
    const admin = await signUp('ingest');
    const body = `# Contact\n\nWrite to ${RAW_PII.email} or call ${RAW_PII.phone}.`;
    const plainId = await upload(admin, 'Plain', body);
    await request(http)
      .patch('/v1/workspace/settings')
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({ redactDocumentsOnIngest: true })
      .expect(200)
      .expect((response) => {
        expect(response.body.redactDocumentsOnIngest).toBe(true);
        expect(response.body.questionRedaction).toBe('always');
      });
    const redacted = await request(http)
      .post('/v1/documents')
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({ title: `Notes from ${RAW_PII.email}`, sourceUri: `synthetic://e2e/${randomUUID()}`, body })
      .expect(202);
    expect(redacted.body.redactionCount).toBe(3);
    expect(redacted.body.title).toBe('Notes from [EMAIL_1]');
    await waitReady(admin, plainId);
    await waitReady(admin, redacted.body.id as string);

    const plain = await prisma.document.findUniqueOrThrow({ where: { id: plainId } });
    expect(plain.body).toContain(RAW_PII.email);
    const stored = await prisma.document.findUniqueOrThrow({
      where: { id: redacted.body.id as string },
      include: { chunks: true },
    });
    expect(stored.body).toContain('[EMAIL_1]');
    expect(stored.body).toContain('[PHONE_1]');
    expect(stored.chunks.length).toBeGreaterThan(0);
    expectNoRawPii(stored.body + stored.chunks.map((chunk) => chunk.content).join('\n'));
  });

  it('keeps soft delete separate, and hard erasure removes the document, its chunks, and vectors', async () => {
    const admin = await signUp('erase-doc');
    const member = await joinWorkspace('erase-member', admin.workspaceId, 'MEMBER');
    const outsider = await signUp('erase-outsider');
    const documentId = await upload(admin, 'Erasable', '# Erasable\n\nThis synthetic article will be erased.');
    await waitReady(admin, documentId);
    const before = await chunkCounts(documentId);
    expect(before.chunks).toBeGreaterThan(0);
    expect(before.vectors).toBe(before.chunks);

    await request(http)
      .delete(`/v1/documents/${documentId}`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(204);
    expect(await chunkCounts(documentId)).toEqual(before);

    await request(http)
      .post(`/v1/documents/${documentId}/erase`)
      .set('authorization', `Bearer ${member.accessToken}`)
      .expect(403);
    await request(http)
      .post(`/v1/documents/${documentId}/erase`)
      .set('authorization', `Bearer ${outsider.accessToken}`)
      .expect(404);

    const erased = await request(http)
      .post(`/v1/documents/${documentId}/erase`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(erased.body).toEqual(
      expect.objectContaining({
        documentId,
        wasSoftDeleted: true,
        chunksDeleted: before.chunks,
        embeddingsDeleted: before.vectors,
        chunksRemaining: 0,
      }),
    );
    expect(await chunkCounts(documentId)).toEqual({ chunks: 0, vectors: 0 });
    const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n FROM "documents" WHERE id = ${documentId}::uuid
    `;
    expect(Number(rows[0]?.n)).toBe(0);
    await request(http)
      .post(`/v1/documents/${documentId}/erase`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(404);
  });

  it('runs a user erasure job to completion, removes the data, and returns a receipt without PII', async () => {
    const owner = await signUp('erasure-owner');
    const leaver = await joinWorkspace('erasure-leaver', owner.workspaceId, 'ADMIN');
    const documentId = await upload(leaver, 'Leaver notes', '# Leaver notes\n\nSynthetic text uploaded by the leaver.');
    await waitReady(leaver, documentId);
    await request(http)
      .post('/v1/ask')
      .set('authorization', `Bearer ${leaver.accessToken}`)
      .send({ question: `Contact me at ${RAW_PII.email} about leaver notes` })
      .expect(200);
    const chunks = await chunkCounts(documentId);

    const requested = await request(http)
      .post('/v1/privacy/erasure')
      .set('authorization', `Bearer ${leaver.accessToken}`)
      .send({})
      .expect(202);
    expect(requested.body.status).toBe('requested');
    expect(requested.body.receiptToken).toEqual(expect.any(String));

    await request(http).get(`/v1/privacy/erasure/${requested.body.id}`).expect(404);
    await request(http)
      .get(`/v1/privacy/erasure/${requested.body.id}`)
      .set('x-erasure-receipt-token', 'wrong-token')
      .expect(404);

    const done = await waitForErasure(requested.body.id as string, requested.body.receiptToken as string);
    expect(done.status).toBe('completed');
    expect(done.receipt.counts).toEqual({
      usersDeleted: 1,
      // One from sign-up and one from the sign-in in joinWorkspace.
      refreshTokensDeleted: 2,
      identitiesDeleted: 1,
      askHistoryDeleted: 1,
      documentsDeleted: 1,
      documentsReassigned: 0,
      chunksDeleted: chunks.chunks,
      embeddingsDeleted: chunks.vectors,
    });
    expect(done.receipt.deletedDocumentIds).toEqual([documentId]);
    expect(done.receipt.workspace).toEqual({ deleted: false, renamed: false });
    expect(JSON.stringify(done)).not.toContain(leaver.email);
    expect(JSON.stringify(done)).not.toContain('erasure-leaver person');

    expect(await prisma.user.findUnique({ where: { id: leaver.userId } })).toBeNull();
    expect(await prisma.refreshToken.count({ where: { userId: leaver.userId } })).toBe(0);
    expect(await prisma.identity.count({ where: { userId: leaver.userId } })).toBe(0);
    expect(await prisma.askHistory.count({ where: { userId: leaver.userId } })).toBe(0);
    expect(await prisma.document.findUnique({ where: { id: documentId } })).toBeNull();
    expect(await chunkCounts(documentId)).toEqual({ chunks: 0, vectors: 0 });

    await request(http)
      .get('/v1/auth/me')
      .set('authorization', `Bearer ${leaver.accessToken}`)
      .expect(401);
    await request(http)
      .post('/v1/auth/sign-in')
      .send({ email: leaver.email, password: PASSWORD })
      .expect(401);

    const again = await app.get(ErasureRunner).run(requested.body.id as string);
    expect(again).toEqual(done.receipt);
    const owners = await request(http)
      .get('/v1/workspace/members')
      .set('authorization', `Bearer ${owner.accessToken}`)
      .expect(200);
    expect(owners.body.members.map((member: { id: string }) => member.id)).toEqual([owner.userId]);
  });

  it('reassigns uploads on request, blocks erasing the last admin, and deletes a solo workspace', async () => {
    const admin = await signUp('reassign-admin');
    const author = await joinWorkspace('reassign-author', admin.workspaceId, 'ADMIN');
    const documentId = await upload(author, 'Kept doc', '# Kept doc\n\nSynthetic text that should stay.');
    await waitReady(author, documentId);

    const forAuthor = await request(http)
      .post(`/v1/privacy/erasure/users/${author.userId}`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({ reassignUploadsTo: admin.userId })
      .expect(202);
    const done = await waitForErasure(forAuthor.body.id as string, forAuthor.body.receiptToken as string);
    expect(done.receipt.counts.documentsReassigned).toBe(1);
    expect(done.receipt.counts.documentsDeleted).toBe(0);
    const kept = await prisma.document.findUniqueOrThrow({ where: { id: documentId } });
    expect(kept.uploadedById).toBe(admin.userId);
    expect((await chunkCounts(documentId)).chunks).toBeGreaterThan(0);

    const member = await joinWorkspace('reassign-member', admin.workspaceId, 'MEMBER');
    await request(http)
      .post('/v1/privacy/erasure')
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({})
      .expect(409);
    await request(http)
      .post(`/v1/privacy/erasure/users/${admin.userId}`)
      .set('authorization', `Bearer ${member.accessToken}`)
      .send({})
      .expect(403);

    const outsider = await signUp('reassign-outsider');
    await request(http)
      .post(`/v1/privacy/erasure/users/${member.userId}`)
      .set('authorization', `Bearer ${outsider.accessToken}`)
      .send({})
      .expect(404);
    expect(await prisma.erasureRequest.count({ where: { subjectUserId: member.userId } })).toBe(0);

    const solo = await signUp('solo');
    const soloRequest = await request(http)
      .post('/v1/privacy/erasure')
      .set('authorization', `Bearer ${solo.accessToken}`)
      .send({})
      .expect(202);
    const soloDone = await waitForErasure(
      soloRequest.body.id as string,
      soloRequest.body.receiptToken as string,
    );
    expect(soloDone.receipt.workspace.deleted).toBe(true);
    expect(await prisma.workspace.findUnique({ where: { id: solo.workspaceId } })).toBeNull();
  });

  it('exports only the signed-in person\'s own data, without secrets', async () => {
    const admin = await signUp('export-admin');
    const member = await joinWorkspace('export-member', admin.workspaceId, 'MEMBER');
    await request(http)
      .post('/v1/ask')
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({ question: 'Admin-only question about invoices' })
      .expect(200);
    await request(http)
      .post('/v1/ask')
      .set('authorization', `Bearer ${member.accessToken}`)
      .send({ question: `Member question, reach me at ${RAW_PII.email}` })
      .expect(200);

    const exported = await request(http)
      .get('/v1/privacy/export')
      .set('authorization', `Bearer ${member.accessToken}`)
      .expect(200);
    expect(exported.headers['content-disposition']).toContain('attachment');
    expect(exported.body.user.id).toBe(member.userId);
    expect(exported.body.user.email).toBe(member.email);
    expect(exported.body.askHistory).toHaveLength(1);
    expect(exported.body.askHistory[0].redactedQuestion).toBe('Member question, reach me at [EMAIL_1]');
    const text = JSON.stringify(exported.body);
    expect(text).not.toContain(admin.email);
    expect(text).not.toContain(admin.userId);
    expect(text).not.toContain('Admin-only question');
    expect(text).not.toMatch(/passwordHash|tokenHash|codeVerifier|argon2/);
    expect(exported.body.auditEvents.map((event: { action: string }) => event.action)).toContain(
      'auth.sign_in',
    );
    await request(http).get('/v1/privacy/export').expect(401);
  });

  it('writes audit rows without PII, paginates them, hides them from members and other workspaces, and rejects mutation', async () => {
    const admin = await signUp('audit-admin');
    const member = await joinWorkspace('audit-member', admin.workspaceId, 'MEMBER');
    const other = await signUp('audit-other');
    await request(http)
      .post('/v1/auth/sign-in')
      .send({ email: admin.email, password: 'wrong-password-123' })
      .expect(401);
    const documentId = await upload(admin, 'Audited', '# Audited\n\nSynthetic text for the audit test.');
    await request(http)
      .delete(`/v1/documents/${documentId}`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(204);
    await request(http)
      .post(`/v1/documents/${documentId}/erase`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    await request(http)
      .patch(`/v1/workspace/members/${member.userId}/role`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(200);
    await request(http)
      .patch(`/v1/workspace/members/${member.userId}/role`)
      .set('authorization', `Bearer ${member.accessToken}`)
      .send({ role: 'MEMBER' })
      .expect(200);
    await request(http)
      .patch(`/v1/workspace/members/${admin.userId}/role`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send({ role: 'MEMBER' })
      .expect(409);
    await request(http)
      .get('/v1/privacy/export')
      .set('authorization', `Bearer ${member.accessToken}`)
      .expect(200);

    await request(http)
      .get('/v1/audit')
      .set('authorization', `Bearer ${member.accessToken}`)
      .expect(403);

    const all = await request(http)
      .get('/v1/audit?limit=100')
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    const actions = all.body.events.map((event: { action: string }) => event.action);
    for (const action of [
      'auth.sign_up',
      'auth.sign_in',
      'auth.sign_in_failed',
      'document.uploaded',
      'document.deleted',
      'document.erased',
      'member.role_changed',
      'privacy.export',
    ]) {
      expect(actions).toContain(action);
    }
    const erasedEvent = all.body.events.find((event: { action: string }) => event.action === 'document.erased');
    expect(erasedEvent).toEqual(
      expect.objectContaining({
        actorType: 'user',
        actorUserId: admin.userId,
        targetType: 'document',
        targetId: documentId,
        workspaceId: admin.workspaceId,
        requestId: expect.any(String),
        occurredAt: expect.any(String),
      }),
    );
    const text = JSON.stringify(all.body);
    expect(text).not.toContain(admin.email);
    expect(text).not.toContain(member.email);
    expect(text).not.toContain('audit-admin person');

    const first = await request(http)
      .get('/v1/audit?limit=2')
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    expect(first.body.events).toHaveLength(2);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await request(http)
      .get(`/v1/audit?limit=2&cursor=${first.body.nextCursor}`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .expect(200);
    const firstIds = first.body.events.map((event: { id: string }) => event.id);
    for (const event of second.body.events as Array<{ id: string }>) {
      expect(firstIds).not.toContain(event.id);
      expect(BigInt(event.id) < BigInt(firstIds[1])).toBe(true);
    }

    const foreign = await request(http)
      .get('/v1/audit?limit=100')
      .set('authorization', `Bearer ${other.accessToken}`)
      .expect(200);
    for (const event of foreign.body.events as Array<{ workspaceId: string; targetId: string }>) {
      expect(event.workspaceId).toBe(other.workspaceId);
      expect(event.targetId).not.toBe(documentId);
    }

    const id = BigInt(first.body.events[0].id as string);
    await expect(
      prisma.$executeRaw`UPDATE "audit_events" SET action = 'tampered' WHERE id = ${id}`,
    ).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRaw`DELETE FROM "audit_events" WHERE id = ${id}`).rejects.toThrow(
      /append-only/,
    );
    await expect(prisma.$executeRawUnsafe('TRUNCATE "audit_events"')).rejects.toThrow(/append-only/);
    const still = await prisma.auditEvent.findUniqueOrThrow({ where: { id } });
    expect(still.action).not.toBe('tampered');
  });

  it('purges ask history older than the retention window and schedules the sweep', async () => {
    const admin = await signUp('retention');
    const retention = app.get(RetentionService);
    const days = retention.retentionDays();
    const old = await prisma.askHistory.create({
      data: {
        userId: admin.userId,
        workspaceId: admin.workspaceId,
        redactedQuestion: 'old question',
        known: false,
        createdAt: new Date(Date.now() - (days + 1) * 24 * 60 * 60 * 1000),
      },
    });
    const recent = await prisma.askHistory.create({
      data: {
        userId: admin.userId,
        workspaceId: admin.workspaceId,
        redactedQuestion: 'recent question',
        known: false,
      },
    });
    const result = await retention.purge();
    expect(result.askHistoryDeleted).toBeGreaterThanOrEqual(1);
    expect(await prisma.askHistory.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await prisma.askHistory.findUnique({ where: { id: recent.id } })).not.toBeNull();

    const queue = app.get<Queue>(getQueueToken(PRIVACY_QUEUE));
    await retention.schedule();
    try {
      const schedulers = await queue.getJobSchedulers();
      expect(schedulers.map((scheduler) => scheduler.key)).toContain(RETENTION_SCHEDULER_ID);
    } finally {
      await queue.removeJobScheduler(RETENTION_SCHEDULER_ID);
    }
  });
});
