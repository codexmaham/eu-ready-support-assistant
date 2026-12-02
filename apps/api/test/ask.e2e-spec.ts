import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { DONT_KNOW_ANSWER } from '../src/retrieval/extractive-answer';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(180_000);

const SOURCE = 'synthetic://e2e/harborleaf-password-reset';
const BODY = [
  '# Staff password reset',
  '',
  '> Fictional help-center article for Harborleaf, a made-up EU SaaS. Harborleaf is not a real company. This file contains no customer data.',
  '',
  'A Harborleaf owner resets a staff password from the E2E panel labeled Quartz-19. The reset code expires after 20 minutes.',
  '',
].join('\n');

describe('API slice 2 ingest and ask', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let documentId: string;
  let accessToken = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await prisma.document.deleteMany({ where: { sourceUri: SOURCE } });
    const signedUp = await request(app.getHttpServer())
      .post('/v1/auth/sign-up')
      .send({
        email: `ask-${randomUUID()}@example.com`,
        password: 'local-demo-password',
        displayName: 'Ask test',
      })
      .expect(201);
    accessToken = signedUp.body.accessToken as string;
  });

  afterAll(async () => {
    if (documentId) {
      await prisma.document.deleteMany({ where: { id: documentId } });
    }
    await app.close();
  });

  async function waitUntilReady(id: string) {
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const response = await request(app.getHttpServer())
        .get(`/v1/documents/${id}`)
        .set('authorization', `Bearer ${accessToken}`)
        .expect(200);
      if (response.body.status === 'ready') {
        return response.body as { status: string; chunkCount: number };
      }
      if (response.body.status === 'failed') {
        throw new Error(`ingest failed: ${response.body.errorMessage}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error('ingest did not become ready');
  }

  it('ingests a synthetic document once, answers from it, and refuses an unrelated question', async () => {
    const created = await request(app.getHttpServer())
      .post('/v1/documents')
      .set('authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Staff password reset',
        sourceUri: SOURCE,
        body: BODY,
      })
      .expect(202);

    expect(created.body.status).toBe('queued');
    expect(created.body.idempotent).toBe(false);
    documentId = created.body.id as string;

    const again = await request(app.getHttpServer())
      .post('/v1/documents')
      .set('authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Staff password reset',
        sourceUri: SOURCE,
        body: BODY,
      })
      .expect(200);
    expect(again.body.id).toBe(documentId);
    expect(again.body.idempotent).toBe(true);

    const ready = await waitUntilReady(documentId);
    expect(ready.chunkCount).toBeGreaterThan(0);

    const cited = await request(app.getHttpServer())
      .post('/v1/ask')
      .set('authorization', `Bearer ${accessToken}`)
      .send({
        question: 'Where is the Quartz-19 panel a Harborleaf owner uses to reset a staff password?',
      })
      .expect(200);

    expect(cited.body.known).toBe(true);
    expect(cited.body.mode).toBe('extractive');
    expect(cited.body.answer).toContain('No language model was called');
    expect(cited.body.answer).toContain('20 minutes');
    expect(cited.body.citations.length).toBeGreaterThan(0);
    expect(cited.body.citations[0]).toEqual(
      expect.objectContaining({
        documentId,
        title: 'Staff password reset',
        chunkId: expect.any(String),
        snippet: expect.stringContaining('Quartz-19'),
        score: expect.any(Number),
      }),
    );

    const unknown = await request(app.getHttpServer())
      .post('/v1/ask')
      .set('authorization', `Bearer ${accessToken}`)
      .send({ question: 'What is the melting point of tungsten in degrees Celsius?' })
      .expect(200);

    expect(unknown.body).toMatchObject({
      known: false,
      mode: 'extractive',
      answer: DONT_KNOW_ANSWER,
      citations: [],
    });
    expect(unknown.body.answer).not.toMatch(/3422|3410/);
  });
});
