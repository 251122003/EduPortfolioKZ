import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { AdminAiFlag, AdminAiFlagsResponse } from '../src/admin/admin-ai-flags.types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import type {
  OrganizationAward,
  OrganizationEvent,
} from '../src/organization-awards/organization-awards.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// End-to-end test of the admin AI flag endpoints (BE-28, UC-5 step 4) against the real local database.
// Needs the demo data (`npx prisma db seed`) for the admin and organization accounts.
// Every run creates its own SYNTHETIC organization, award and flags.
const ADMIN_LOGIN = 'admin@eduportfolio.test';
const ORG_LOGIN = 'org@eduportfolio.test';
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Password-2026';
const PASSWORD = 'Correct-Horse-1';
const LIST = '/api/admin/ai-flags';

function syntheticIin(): string {
  for (;;) {
    const first11 = `0701016${randomInt(0, 10_000).toString().padStart(4, '0')}`;
    const check = iinCheckDigit(first11);
    if (check !== null) {
      return `${first11}${check}`;
    }
  }
}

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

describe('Admin AI flags (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let adminCookie: string;
  let adminId: string;
  let awardId: string;
  const run = randomUUID().slice(0, 8);
  const fullName = 'Флагова Айгерим';
  const iin = syntheticIin();
  const phone = `+7709${randomInt(0, 10_000_000).toString().padStart(7, '0')}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login: ADMIN_LOGIN, password: SEED_PASSWORD })
      .expect(200);
    adminCookie = cookieFrom(adminLogin);
    adminId = (adminLogin.body as { userId: string }).userId;

    // A synthetic verified organization issues one award through the API.
    const organization = await prisma.organization.create({
      data: {
        name: `E2E Flag Org ${run}`,
        bin: `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`,
        type: 'school',
        status: 'verified',
        contact: 'e2e@flags.test',
      },
    });
    const login = `e2e-flags-${run}@eduportfolio.test`;
    await prisma.user.create({
      data: {
        role: 'organization',
        login,
        passwordHash: await argon2.hash(PASSWORD),
        organizationId: organization.id,
      },
    });
    const staff = cookieFrom(
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ login, password: PASSWORD })
        .expect(200),
    );
    const event = (
      await request(app.getHttpServer())
        .post('/api/events')
        .set('Cookie', staff)
        .send({ title: `Flag Olympiad ${run}`, date: '2026-10-15', level: 'regional', subject: 'physics' })
        .expect(201)
    ).body as OrganizationEvent;
    const award = (
      await request(app.getHttpServer())
        .post(`/api/events/${event.id}/awards`)
        .set('Cookie', staff)
        .send({ iin, fullName, phone, type: 'diploma', place: 2, documentNumber: `E2E-FLAG-${run}` })
        .expect(201)
    ).body as OrganizationAward;
    awardId = award.id;
  });

  afterAll(async () => {
    await app.close();
  });

  async function createFlag(): Promise<string> {
    const flag = await prisma.aiFlag.create({
      data: {
        awardId,
        score: 0.9,
        reasons: [
          { source: 'rule', code: 'DUPLICATE_DOCUMENT_NUMBER' },
          { source: 'llm', code: 'LLM_ASSESSMENT', details: ['number looks reused'] },
        ],
        model: 'mock',
      },
    });
    return flag.id;
  }

  function patch(id: string, body: object, cookie = adminCookie): request.Test {
    return request(app.getHttpServer()).patch(`${LIST}/${id}`).set('Cookie', cookie).send(body);
  }

  it('answers 401 without a session and 403 to an organization', async () => {
    const id = await createFlag();
    await request(app.getHttpServer()).get(LIST).expect(401);
    await request(app.getHttpServer()).patch(`${LIST}/${id}`).send({ status: 'confirmed' }).expect(401);

    const org = cookieFrom(
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ login: ORG_LOGIN, password: SEED_PASSWORD })
        .expect(200),
    );
    const list = await request(app.getHttpServer()).get(LIST).set('Cookie', org).expect(403);
    expect((list.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    await patch(id, { status: 'confirmed' }, org).expect(403);
    const flag = await prisma.aiFlag.findUniqueOrThrow({ where: { id } });
    expect(flag.status).toBe('open');
  });

  it('lists the flag with award data and without any personal data', async () => {
    const id = await createFlag();
    const response = await request(app.getHttpServer()).get(LIST).set('Cookie', adminCookie).expect(200);
    const { flags } = response.body as AdminAiFlagsResponse;
    const flag = flags.find((item) => item.id === id);
    expect(flag).toEqual({
      id,
      score: 0.9,
      reasons: [
        { source: 'rule', code: 'DUPLICATE_DOCUMENT_NUMBER' },
        { source: 'llm', code: 'LLM_ASSESSMENT', details: ['number looks reused'] },
      ],
      model: 'mock',
      status: 'open',
      createdAt: expect.any(String) as unknown,
      award: {
        documentNumber: `E2E-FLAG-${run}`,
        type: 'diploma',
        place: 2,
        status: 'active',
        event: { title: `Flag Olympiad ${run}`, date: '2026-10-15', level: 'regional' },
        organization: { name: `E2E Flag Org ${run}` },
      },
    });

    // open flags come before reviewed ones.
    const firstReviewed = flags.findIndex((item) => item.status !== 'open');
    if (firstReviewed !== -1) {
      expect(flags.slice(firstReviewed).every((item) => item.status !== 'open')).toBe(true);
    }

    const text = JSON.stringify(response.body);
    for (const secret of [iin, phone, phone.slice(1), fullName, 'studentId', 'iin', 'phone', 'fullName']) {
      expect(text).not.toContain(secret);
    }
  });

  it('confirms an open flag once, audits it and leaves the award unchanged', async () => {
    const id = await createFlag();
    const before = await prisma.award.findUniqueOrThrow({ where: { id: awardId } });

    const response = await patch(id, { status: 'confirmed' }).expect(200);
    expect((response.body as AdminAiFlag).status).toBe('confirmed');
    expect((response.body as AdminAiFlag).award.status).toBe('active');

    const stored = await prisma.aiFlag.findUniqueOrThrow({ where: { id } });
    expect(stored.status).toBe('confirmed');
    expect(stored.reviewedBy).toBe(adminId);

    const audit = await prisma.auditLog.findMany({ where: { entity: 'ai_flag', entityId: id } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: adminId,
      action: 'status_change',
      before: { status: 'open' },
      after: { status: 'confirmed' },
    });

    // A second decision is refused.
    const again = await patch(id, { status: 'dismissed' }).expect(409);
    expect((again.body as { error: { code: string } }).error.code).toBe('AI_FLAG_STATUS_CONFLICT');
    expect((await prisma.aiFlag.findUniqueOrThrow({ where: { id } })).status).toBe('confirmed');

    // FR-23: the award status is not touched by the review.
    const after = await prisma.award.findUniqueOrThrow({ where: { id: awardId } });
    expect(after.status).toBe('active');
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  it('dismisses an open flag', async () => {
    const id = await createFlag();
    const response = await patch(id, { status: 'dismissed' }).expect(200);
    expect((response.body as AdminAiFlag).status).toBe('dismissed');
    await patch(id, { status: 'dismissed' }).expect(409);
    const award = await prisma.award.findUniqueOrThrow({ where: { id: awardId } });
    expect(award.status).toBe('active');
  });

  it('answers 404 for an unknown flag and 422 for a bad id or status', async () => {
    const unknown = await patch(randomUUID(), { status: 'confirmed' }).expect(404);
    expect((unknown.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');

    const id = await createFlag();
    await patch('not-a-uuid', { status: 'confirmed' }).expect(422);
    await patch(id, { status: 'open' }).expect(422);
    await patch(id, {}).expect(422);
    expect((await prisma.aiFlag.findUniqueOrThrow({ where: { id } })).status).toBe('open');
  });
});
