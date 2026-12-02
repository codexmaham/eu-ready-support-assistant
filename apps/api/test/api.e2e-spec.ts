import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(30_000);

describe('API slice 1', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health is a liveness probe and says the slice is in progress', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .set('x-request-id', 'reviewer-health-1')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('reviewer-health-1');
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.body).toEqual({
      status: 'ok',
      service: 'eu-ready-support-assistant-api',
      slice: 4,
      statusLabel: 'in_progress',
    });
  });

  it('GET /ready pings Postgres', async () => {
    const response = await request(app.getHttpServer()).get('/ready').expect(200);

    expect(response.body.status).toBe('ok');
    expect(response.body.details.database.status).toBe('up');
    expect(response.body.details.redis.status).toBe('up');
    expect(response.headers['x-request-id']).toEqual(expect.any(String));
  });

  it('GET /v1/meta reports slice 4 privacy features and leaves tracing and eval off', async () => {
    const response = await request(app.getHttpServer()).get('/v1/meta').expect(200);

    expect(response.body.status).toBe('in_progress');
    expect(response.body.slice).toBe(4);
    expect(response.body.capabilities).toEqual({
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
    });
    expect(response.body.oauth).toEqual({ github: false });
    expect(response.body.routes.live).toContain('POST /v1/auth/sign-in');
    expect(response.body.routes.live).toContain('POST /v1/ask');
    expect(response.body.routes.live).toContain('POST /v1/privacy/erasure');
    expect(response.body.routes.planned).toEqual([]);
  });

  it('GET /v1/does-not-exist returns the error envelope and the request id', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/does-not-exist')
      .set('x-request-id', 'reviewer-missing-1')
      .expect(404);

    expect(response.body.statusCode).toBe(404);
    expect(response.body.requestId).toBe('reviewer-missing-1');
    expect(response.body.path).toBe('/v1/does-not-exist');
    expect(response.body.timestamp).toEqual(expect.any(String));
  });

  it('replaces a request id that is not safe to echo', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .set('x-request-id', 'bad id')
      .expect(200);

    expect(response.headers['x-request-id']).not.toContain('bad');
    expect(response.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('wires User, Document, and Chunk, including vector lineage by document id', async () => {
    const extensions = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'vector'
    `;
    expect(extensions).toHaveLength(1);

    const embedding = await prisma.$queryRaw<Array<{ udt_name: string }>>`
      SELECT udt_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'chunks'
        AND column_name = 'embedding'
    `;
    expect(embedding[0]?.udt_name).toBe('vector');

    const indexes = await prisma.$queryRaw<Array<{ indexdef: string }>>`
      SELECT indexdef
      FROM pg_indexes
      WHERE schemaname = 'public' AND tablename IN ('users', 'documents', 'chunks')
    `;
    const definitions = indexes.map((index) => index.indexdef);
    expect(definitions.some((index) => index.includes('(email)'))).toBe(true);
    expect(definitions.some((index) => index.includes('(document_id)'))).toBe(
      true,
    );
    expect(definitions.some((index) => index.includes('(deleted_at)'))).toBe(
      true,
    );
    expect(
      definitions.some(
        (index) =>
          index.includes('chunks_embedding_hnsw_idx') && index.toLowerCase().includes('hnsw'),
      ),
    ).toBe(true);

    const vectorType = await prisma.$queryRaw<Array<{ formatted: string }>>`
      SELECT format_type(a.atttypid, a.atttypmod) AS formatted
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'chunks' AND a.attname = 'embedding'
    `;
    expect(vectorType[0]?.formatted).toBe('vector(384)');

    const stamp = randomUUID();
    const workspace = await prisma.workspace.create({
      data: { name: `probe ${stamp}` },
    });
    const document = await prisma.document.create({
      data: {
        title: 'Slice 1 schema probe',
        sourceUri: `synthetic://demo/${stamp}`,
        checksum: stamp,
        byteSize: 24,
        workspaceId: workspace.id,
        chunks: {
          create: {
            chunkIndex: 0,
            startOffset: 0,
            endOffset: 24,
            content: 'Synthetic demo sentence.',
          },
        },
      },
      include: { chunks: true },
    });

    try {
      expect(document.chunks).toHaveLength(1);
      expect(document.chunks[0]?.documentId).toBe(document.id);
      expect(await prisma.user.count()).toBeGreaterThanOrEqual(0);
    } finally {
      await prisma.document.delete({ where: { id: document.id } });
      await prisma.workspace.delete({ where: { id: workspace.id } });
    }

    expect(
      await prisma.chunk.count({ where: { documentId: document.id } }),
    ).toBe(0);
  });
});

describe('GET /ready when the database check fails', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: jest.fn(),
        $disconnect: jest.fn(),
        $queryRaw: jest.fn().mockRejectedValue(new Error('connection refused')),
        onModuleInit: jest.fn(),
        onModuleDestroy: jest.fn(),
      })
      .compile();

    app = moduleFixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 503 and keeps the check details', async () => {
    const response = await request(app.getHttpServer()).get('/ready').expect(503);

    expect(response.body.status).toBe('error');
    expect(response.body.error.database.status).toBe('down');
    expect(response.body.requestId).toEqual(expect.any(String));
    expect(response.headers['x-request-id']).toBe(response.body.requestId);
  });
});
