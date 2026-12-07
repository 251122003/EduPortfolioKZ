import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AiReviewService } from '../src/ai-review/ai-review.service.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SMS_SENDER } from '../src/auth/sms/sms-sender.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import type {
  OrganizationAward,
  OrganizationEvent,
} from '../src/organization-awards/organization-awards.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { InMemorySmsSender } from './support/in-memory-sms-sender.js';

// End-to-end test of UC-5 against the real local database from backend/.env.
// The timer is off (AI_WORKER_ENABLED=false in vitest.config.e2e.ts); the test runs the worker itself.
// Every run creates its own SYNTHETIC organization, IIN and phone.
const PASSWORD = 'Correct-Horse-1';

function syntheticIin(): string {
  for (;;) {
    const first11 = `0701015${randomInt(0, 10_000).toString().padStart(4, '0')}`;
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

describe('AI review worker (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SMS_SENDER)
      .useValue(new InMemorySmsSender())
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('flags an award with a future event date and leaves the award active', async () => {
    const organization = await prisma.organization.create({
      data: {
        name: `E2E AI Org ${run}`,
        bin: `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`,
        type: 'education_center',
        status: 'verified',
        contact: 'e2e@olympiad.test',
      },
    });
    const login = `e2e-ai-${run}@eduportfolio.test`;
    await prisma.user.create({
      data: {
        role: 'organization',
        login,
        passwordHash: await argon2.hash(PASSWORD),
        organizationId: organization.id,
      },
    });
    const session = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login, password: PASSWORD })
      .expect(200);
    const cookie = cookieFrom(session);

    const nextYear = new Date();
    nextYear.setUTCFullYear(nextYear.getUTCFullYear() + 1);
    const event = (
      await request(app.getHttpServer())
        .post('/api/events')
        .set('Cookie', cookie)
        .send({
          title: `Future Olympiad ${run}`,
          date: nextYear.toISOString().slice(0, 10),
          level: 'regional',
          subject: 'physics',
        })
        .expect(201)
    ).body as OrganizationEvent;

    const fullName = 'Болашақова Айгерим';
    const award = (
      await request(app.getHttpServer())
        .post(`/api/events/${event.id}/awards`)
        .set('Cookie', cookie)
        .send({
          iin: syntheticIin(),
          fullName,
          phone: `+7709${randomInt(0, 10_000_000).toString().padStart(7, '0')}`,
          type: 'diploma',
          place: 1,
          documentNumber: `E2E-AI-${run}`,
        })
        .expect(201)
    ).body as OrganizationAward;

    const before = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });
    const job = await prisma.aiJob.findFirstOrThrow({ where: { awardId: award.id } });
    // Older queued jobs may wait in the dev database: put this one first in the queue.
    await prisma.aiJob.update({
      where: { id: job.id },
      data: { runAfter: new Date('2000-01-01T00:00:00.000Z') },
    });

    await expect(app.get(AiReviewService).processNextJob()).resolves.toBe(true);

    const finished = await prisma.aiJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(finished.status).toBe('done');
    expect(finished.finishedAt).not.toBeNull();
    expect(finished.attempts).toBe(0);

    const flags = await prisma.aiFlag.findMany({ where: { awardId: award.id } });
    expect(flags).toHaveLength(1);
    expect(flags[0].status).toBe('open');
    expect(flags[0].model).toBe('mock');
    expect(Number(flags[0].score)).toBeCloseTo(0.7);
    expect(flags[0].reasons).toEqual([{ source: 'rule', code: 'FUTURE_EVENT_DATE' }]);

    // FR-23: the worker never changes the award.
    const after = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });
    expect(after.status).toBe('active');
    expect(after.updatedAt).toEqual(before.updatedAt);

    const audit = await prisma.auditLog.findMany({
      where: { entityId: { in: [flags[0].id, job.id] } },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.map((entry) => `${entry.entity}:${entry.action}`).sort()).toEqual([
      'ai_flag:create',
      'ai_job:done',
    ]);
    expect(audit.every((entry) => entry.actorId === null)).toBe(true);
    expect(JSON.stringify(audit)).not.toContain('Айгерим');
  });
});
