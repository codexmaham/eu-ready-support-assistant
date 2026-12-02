import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { GITHUB_OAUTH } from '../src/auth/github-oauth';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(60_000);

const PASSWORD = 'local-demo-password';

function cookie(response: request.Response, name: string): string {
  const raw = response.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const found = list.find((item) => item.startsWith(`${name}=`));
  if (!found) {
    throw new Error(`missing ${name} cookie`);
  }
  return found.split(';')[0] ?? found;
}

describe('API slice 3 auth', () => {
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

  it('signs up and signs in without saying whether an email is taken', async () => {
    const email = `person-${randomUUID()}@example.com`;
    const created = await request(app.getHttpServer())
      .post('/v1/auth/sign-up')
      .send({ email, password: PASSWORD, displayName: 'Local demo' })
      .expect(201);
    expect(created.body.user.role).toBe('ADMIN');
    expect(created.body.accessToken).toEqual(expect.any(String));
    expect(cookie(created, 'esa_refresh')).toContain('esa_refresh=');
    expect(JSON.stringify(created.body)).not.toContain('refreshToken');

    const duplicate = await request(app.getHttpServer())
      .post('/v1/auth/sign-up')
      .send({ email, password: PASSWORD, displayName: 'Local demo' })
      .expect(409);
    expect(duplicate.body.message).toBe('Could not create an account with those details');
    expect(JSON.stringify(duplicate.body).toLowerCase()).not.toContain('exist');

    const wrong = await request(app.getHttpServer())
      .post('/v1/auth/sign-in')
      .send({ email, password: 'not-the-password' })
      .expect(401);
    const missing = await request(app.getHttpServer())
      .post('/v1/auth/sign-in')
      .send({ email: `missing-${randomUUID()}@example.com`, password: PASSWORD })
      .expect(401);
    expect(wrong.body.message).toBe(missing.body.message);

    const signedIn = await request(app.getHttpServer())
      .post('/v1/auth/sign-in')
      .send({ email, password: PASSWORD })
      .expect(200);
    const me = await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('authorization', `Bearer ${signedIn.body.accessToken}`)
      .expect(200);
    expect(me.body.email).toBe(email);
  });

  it('rotates refresh tokens and revokes the family when a used token is presented again', async () => {
    const email = `rotate-${randomUUID()}@example.com`;
    const created = await request(app.getHttpServer())
      .post('/v1/auth/sign-up')
      .send({ email, password: PASSWORD, displayName: 'Rotate' })
      .expect(201);
    const first = cookie(created, 'esa_refresh');

    const rotated = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .set('cookie', first)
      .expect(200);
    const second = cookie(rotated, 'esa_refresh');
    expect(second).not.toBe(first);

    await request(app.getHttpServer()).post('/v1/auth/refresh').set('cookie', first).expect(401);
    await request(app.getHttpServer()).post('/v1/auth/refresh').set('cookie', second).expect(401);

    const again = await request(app.getHttpServer())
      .post('/v1/auth/sign-in')
      .send({ email, password: PASSWORD })
      .expect(200);
    await request(app.getHttpServer())
      .post('/v1/auth/sign-out')
      .set('cookie', cookie(again, 'esa_refresh'))
      .expect(204);
    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .set('cookie', cookie(again, 'esa_refresh'))
      .expect(401);
  });

  it('returns 403 for a member ingest and does not retrieve another workspace', async () => {
    const adminEmail = `admin-${randomUUID()}@example.com`;
    const memberEmail = `member-${randomUUID()}@example.com`;
    const otherEmail = `other-${randomUUID()}@example.com`;
    const admin = await request(app.getHttpServer())
      .post('/v1/auth/sign-up')
      .send({ email: adminEmail, password: PASSWORD, displayName: 'Admin' })
      .expect(201);
    const memberSignup = await request(app.getHttpServer())
      .post('/v1/auth/sign-up')
      .send({ email: memberEmail, password: PASSWORD, displayName: 'Member' })
      .expect(201);
    await prisma.user.update({
      where: { id: memberSignup.body.user.id as string },
      data: { role: 'MEMBER', workspaceId: admin.body.user.workspaceId as string },
    });
    const member = await request(app.getHttpServer())
      .post('/v1/auth/sign-in')
      .send({ email: memberEmail, password: PASSWORD })
      .expect(200);

    const phrase = `tenant-only-${randomUUID()}`;
    const document = await request(app.getHttpServer())
      .post('/v1/documents')
      .set('authorization', `Bearer ${admin.body.accessToken}`)
      .send({
        title: 'Tenant note',
        sourceUri: `synthetic://e2e/${phrase}`,
        body: `Only workspace A knows the code ${phrase}.`,
      })
      .expect(202);

    await request(app.getHttpServer())
      .post('/v1/documents')
      .set('authorization', `Bearer ${member.body.accessToken}`)
      .send({ title: 'Nope', body: 'A member cannot ingest this text.' })
      .expect(403);

    const other = await request(app.getHttpServer())
      .post('/v1/auth/sign-up')
      .send({ email: otherEmail, password: PASSWORD, displayName: 'Other' })
      .expect(201);

    for (let attempt = 0; attempt < 40; attempt += 1) {
      const ready = await request(app.getHttpServer())
        .get(`/v1/documents/${document.body.id}`)
        .set('authorization', `Bearer ${admin.body.accessToken}`);
      if (ready.body.status === 'ready') {
        break;
      }
      if (ready.body.status === 'failed') {
        throw new Error(ready.body.errorMessage);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    const isolated = await request(app.getHttpServer())
      .post('/v1/ask')
      .set('authorization', `Bearer ${other.body.accessToken}`)
      .send({ question: `What is the code ${phrase}?` })
      .expect(200);
    expect(isolated.body.known).toBe(false);
    expect(isolated.body.citations).toEqual([]);

    const own = await request(app.getHttpServer())
      .post('/v1/ask')
      .set('authorization', `Bearer ${admin.body.accessToken}`)
      .send({ question: `What is the code ${phrase}?` })
      .expect(200);
    expect(own.body.known).toBe(true);
    expect(own.body.citations[0].documentId).toBe(document.body.id);
  });

  it('returns 429 with Retry-After after repeated sign-in attempts', async () => {
    const email = `limited-${randomUUID()}@example.com`;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/v1/auth/sign-in')
        .send({ email, password: PASSWORD })
        .expect(401);
    }
    const limited = await request(app.getHttpServer())
      .post('/v1/auth/sign-in')
      .send({ email, password: PASSWORD })
      .expect(429);
    expect(limited.body.statusCode).toBe(429);
    expect(limited.body.message).toBe('Too many requests. Try again later.');
    expect(limited.body.requestId).toEqual(expect.any(String));
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('hides GitHub OAuth when it is not configured', async () => {
    await request(app.getHttpServer()).get('/v1/auth/oauth/github').expect(404);
  });
});

describe('mocked GitHub OAuth callback', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GITHUB_OAUTH)
      .useValue({
        enabled: () => true,
        authorizationUrl: ({ state, codeChallenge }: { state: string; codeChallenge: string }) =>
          `https://github.com/login/oauth/authorize?state=${encodeURIComponent(state)}&code_challenge=${codeChallenge}`,
        exchange: async () => ({
          providerUserId: `gh-${randomUUID()}`,
          email: `octo-${randomUUID()}@example.com`,
          login: 'octo',
        }),
      })
      .compile();
    app = moduleFixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('completes the callback without calling GitHub', async () => {
    const start = await request(app.getHttpServer()).get('/v1/auth/oauth/github').expect(302);
    const location = new URL(start.headers.location as string);
    expect(location.hostname).toBe('github.com');
    const state = location.searchParams.get('state');
    expect(state).toEqual(expect.any(String));

    const callback = await request(app.getHttpServer())
      .get('/v1/auth/oauth/github/callback')
      .query({ code: 'mock-code', state })
      .expect(200);
    expect(callback.body.user.email).toMatch(/@example.com$/);
    expect(callback.body.user.role).toBe('ADMIN');
    expect(cookie(callback, 'esa_refresh')).toContain('esa_refresh=');

    const me = await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('authorization', `Bearer ${callback.body.accessToken}`)
      .expect(200);
    expect(me.body.id).toBe(callback.body.user.id);
  });
});
