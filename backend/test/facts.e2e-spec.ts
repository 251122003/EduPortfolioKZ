import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { FACTS_CLOCK } from '../src/facts/facts.clock.js';
import { FactsRepository } from '../src/facts/facts.repository.js';
import type {
  AdminFact,
  AdminFactsResponse,
  PublicFact,
  PublicFactsResponse,
} from '../src/facts/facts.types.js';
import { isoWeek, pickFactForWeek } from '../src/facts/fact-week.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// End-to-end test of the "fact of the week" endpoints (BE-34) against the real local database.
// Needs the demo data (`npx prisma db seed`) for the admin and organization accounts and the facts.
// Public and admin tests share one file: Vitest runs test files in parallel, and a fact created
// by an admin test would change the rotation another file expects. Inside a file tests run in order.
// The clock is fixed, so the expected fact is computed from the database by the same rule.
const ADMIN_LOGIN = 'admin@eduportfolio.test';
const ORG_LOGIN = 'org@eduportfolio.test';
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Password-2026';
const CURRENT = '/api/facts/current';
const LIST = '/api/facts';
const ADMIN = '/api/admin/facts';
const DAY_MS = 24 * 60 * 60 * 1000;

function cookieFrom(response: request.Response): string {
  const header: unknown = response.headers['set-cookie'];
  const cookies = Array.isArray(header)
    ? header.filter((c): c is string => typeof c === 'string')
    : [];
  const session = cookies.find((cookie) => cookie.startsWith('session='));
  if (session === undefined) {
    throw new Error('No session cookie in the response');
  }
  return session.split(';')[0];
}

describe('Facts of the week (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let adminCookie: string;
  let orgCookie: string;
  // Tuesday of ISO week 50 of 2026.
  let now = new Date('2026-12-08T10:00:00.000Z');
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FACTS_CLOCK)
      .useValue({ now: () => now })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    adminCookie = cookieFrom(
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ login: ADMIN_LOGIN, password: SEED_PASSWORD })
        .expect(200),
    );
    orgCookie = cookieFrom(
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ login: ORG_LOGIN, password: SEED_PASSWORD })
        .expect(200),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  /** The fact the rule gives for `now`, read straight from the database. */
  async function expectedFact(): Promise<PublicFact> {
    const active = await prisma.fact.findMany({ where: { active: true } });
    const fact = pickFactForWeek(active, now);
    if (fact === null) {
      throw new Error('No active facts: run `npx prisma db seed`');
    }
    const { textRu, textKk, sourceName, sourceUrl, theme } = fact;
    return { textRu, textKk, sourceName, sourceUrl, theme };
  }

  function validFact(overrides: object = {}): object {
    return {
      textRu: `E2E факт ${run}`,
      textKk: `E2E дерек ${run}`,
      sourceName: 'E2E source',
      sourceUrl: `https://example.org/e2e/${run}`,
      theme: 'science',
      ...overrides,
    };
  }

  describe('GET /facts/current', () => {
    it('returns the fact of the fixed ISO week, with no id or dates', async () => {
      const response = await request(app.getHttpServer()).get(CURRENT).expect(200);
      expect(response.body).toEqual(await expectedFact());
      expect(response.body).not.toHaveProperty('id');
    });

    it('is the same all week and follows the rotation the next week', async () => {
      now = new Date('2026-12-07T00:00:00.000Z'); // Monday, week 50
      const monday = (await request(app.getHttpServer()).get(CURRENT).expect(200))
        .body as PublicFact;
      now = new Date('2026-12-13T23:59:59.000Z'); // Sunday, week 50
      expect((await request(app.getHttpServer()).get(CURRENT).expect(200)).body).toEqual(monday);

      now = new Date('2026-12-14T00:00:00.000Z'); // Monday, week 51
      expect((await request(app.getHttpServer()).get(CURRENT).expect(200)).body).toEqual(
        await expectedFact(),
      );
    });

    it('answers 204 with an empty body when there is no active fact', async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(FactsRepository)
        .useValue({ findActive: () => Promise.resolve([]) })
        .compile();
      const empty = moduleRef.createNestApplication<NestExpressApplication>();
      configureApp(empty);
      await empty.init();
      try {
        const response = await request(empty.getHttpServer()).get(CURRENT).expect(204);
        expect(response.text).toBe('');
      } finally {
        await empty.close();
      }
    });
  });

  describe('GET /facts', () => {
    it('lists active facts in rotation order with the index of the fact of the week', async () => {
      now = new Date('2026-12-08T10:00:00.000Z'); // week 50
      const response = await request(app.getHttpServer()).get(LIST).expect(200);
      const body = response.body as PublicFactsResponse;

      const ordered = await prisma.fact.findMany({
        where: { active: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      expect(body.facts).toEqual(
        ordered.map(({ textRu, textKk, sourceName, sourceUrl, theme }) => ({
          textRu,
          textKk,
          sourceName,
          sourceUrl,
          theme,
        })),
      );
      expect(body.currentIndex).toBe(isoWeek(now) % ordered.length);
      for (const item of body.facts) {
        expect(item).not.toHaveProperty('id');
        expect(item).not.toHaveProperty('createdAt');
      }

      const current = (await request(app.getHttpServer()).get(CURRENT).expect(200)).body as PublicFact;
      expect(body.facts[body.currentIndex]).toEqual(current);
    });

    it('moves the index with the fixed clock', async () => {
      now = new Date('2026-12-14T00:00:00.000Z'); // week 51
      const body = (await request(app.getHttpServer()).get(LIST).expect(200))
        .body as PublicFactsResponse;
      expect(body.currentIndex).toBe(51 % body.facts.length);
      now = new Date('2026-12-08T10:00:00.000Z');
    });
  });

  describe('admin /admin/facts', () => {
    it('answers 401 without a session and 403 to an organization', async () => {
      await request(app.getHttpServer()).get(ADMIN).expect(401);
      await request(app.getHttpServer()).post(ADMIN).send(validFact()).expect(401);

      const list = await request(app.getHttpServer())
        .get(ADMIN)
        .set('Cookie', orgCookie)
        .expect(403);
      expect((list.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
      await request(app.getHttpServer())
        .post(ADMIN)
        .set('Cookie', orgCookie)
        .send(validFact({ textRu: `forbidden ${run}` }))
        .expect(403);
      expect(await prisma.fact.count({ where: { textRu: `forbidden ${run}` } })).toBe(0);
    });

    it.each(['http://example.org/fact', 'ftp://example.org/fact', 'javascript:alert(1)'])(
      'refuses the non-https source %s with 422',
      async (sourceUrl) => {
        const response = await request(app.getHttpServer())
          .post(ADMIN)
          .set('Cookie', adminCookie)
          .send(validFact({ textRu: `http ${run}`, sourceUrl }))
          .expect(422);
        expect((response.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
        expect(await prisma.fact.count({ where: { textRu: `http ${run}` } })).toBe(0);
      },
    );

    it('refuses an empty PATCH, a non-https PATCH and an unknown id', async () => {
      const [first] = await prisma.fact.findMany({ take: 1 });
      await request(app.getHttpServer())
        .patch(`${ADMIN}/${first.id}`)
        .set('Cookie', adminCookie)
        .send({})
        .expect(422);
      await request(app.getHttpServer())
        .patch(`${ADMIN}/${first.id}`)
        .set('Cookie', adminCookie)
        .send({ sourceUrl: 'http://example.org' })
        .expect(422);
      await request(app.getHttpServer())
        .patch(`${ADMIN}/${randomUUID()}`)
        .set('Cookie', adminCookie)
        .send({ active: false })
        .expect(404);
    });

    it('creates a fact with an audit entry, rotates it in, edits and turns it off', async () => {
      const created = (
        await request(app.getHttpServer())
          .post(ADMIN)
          .set('Cookie', adminCookie)
          .send(validFact())
          .expect(201)
      ).body as AdminFact;
      expect(created).toMatchObject({ ...validFact(), active: true });
      const createAudit = await prisma.auditLog.findMany({
        where: { entity: 'fact', entityId: created.id },
      });
      expect(createAudit.map((entry) => entry.action)).toEqual(['create']);

      const list = (
        await request(app.getHttpServer()).get(ADMIN).set('Cookie', adminCookie).expect(200)
      ).body as AdminFactsResponse;
      expect(list.facts[0].id).toBe(created.id); // newest first

      // The newest fact is last in the rotation: find a week whose index points at it.
      const count = await prisma.fact.count({ where: { active: true } });
      let monday = new Date('2027-01-04T00:00:00.000Z');
      while (isoWeek(monday) % count !== count - 1) {
        monday = new Date(monday.getTime() + 7 * DAY_MS);
      }
      now = monday;
      const shown = (await request(app.getHttpServer()).get(CURRENT).expect(200))
        .body as PublicFact;
      expect(shown.textRu).toBe(`E2E факт ${run}`);

      const edited = (
        await request(app.getHttpServer())
          .patch(`${ADMIN}/${created.id}`)
          .set('Cookie', adminCookie)
          .send({ theme: 'books', textKk: `Жаңа дерек ${run}` })
          .expect(200)
      ).body as AdminFact;
      expect(edited).toMatchObject({ id: created.id, theme: 'books', textKk: `Жаңа дерек ${run}` });

      const off = (
        await request(app.getHttpServer())
          .patch(`${ADMIN}/${created.id}`)
          .set('Cookie', adminCookie)
          .send({ active: false })
          .expect(200)
      ).body as AdminFact;
      expect(off.active).toBe(false);
      const afterOff = (await request(app.getHttpServer()).get(CURRENT).expect(200))
        .body as PublicFact;
      expect(afterOff.textRu).not.toBe(`E2E факт ${run}`);
      expect(afterOff).toEqual(await expectedFact());

      const audit = await prisma.auditLog.findMany({
        where: { entity: 'fact', entityId: created.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      expect(audit.map((entry) => entry.action)).toEqual(['create', 'update', 'update']);
      expect(audit[1].before).toEqual({ textKk: `E2E дерек ${run}`, theme: 'science' });
      expect(audit[1].after).toEqual({ textKk: `Жаңа дерек ${run}`, theme: 'books' });
      expect(audit[2].before).toEqual({ active: true });
      expect(audit[2].after).toEqual({ active: false });
    });

    it('deletes a fact: 401, 403, 422, then 204 with an audit snapshot, then 404', async () => {
      const created = (
        await request(app.getHttpServer())
          .post(ADMIN)
          .set('Cookie', adminCookie)
          .send(validFact({ textRu: `delete ${run}`, active: false }))
          .expect(201)
      ).body as AdminFact;
      const path = `${ADMIN}/${created.id}`;

      await request(app.getHttpServer()).delete(path).expect(401);
      const forbidden = await request(app.getHttpServer())
        .delete(path)
        .set('Cookie', orgCookie)
        .expect(403);
      expect((forbidden.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
      await request(app.getHttpServer())
        .delete(`${ADMIN}/not-a-uuid`)
        .set('Cookie', adminCookie)
        .expect(422);
      expect(await prisma.fact.count({ where: { id: created.id } })).toBe(1);

      const response = await request(app.getHttpServer())
        .delete(path)
        .set('Cookie', adminCookie)
        .expect(204);
      expect(response.text).toBe('');
      expect(await prisma.fact.count({ where: { id: created.id } })).toBe(0);

      const audit = await prisma.auditLog.findMany({
        where: { entity: 'fact', entityId: created.id, action: 'delete' },
      });
      expect(audit).toHaveLength(1);
      expect(audit[0].before).toEqual(created);
      expect(audit[0].after).toBeNull();

      const again = await request(app.getHttpServer())
        .delete(path)
        .set('Cookie', adminCookie)
        .expect(404);
      expect((again.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');
    });
  });
});
