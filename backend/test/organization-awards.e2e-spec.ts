import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SMS_SENDER } from '../src/auth/sms/sms-sender.js';
import type { StudentAwardsResponse } from '../src/awards/awards.types.js';
import { IdentityCrypto } from '../src/common/identity/identity-crypto.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import type { OrgStatus } from '../src/generated/prisma/client.js';
import type {
  OrganizationAward,
  OrganizationAwardsResponse,
  OrganizationEvent,
  OrganizationEventsResponse,
} from '../src/organization-awards/organization-awards.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { InMemorySmsSender } from './support/in-memory-sms-sender.js';

// End-to-end test of UC-2 against the real local database from backend/.env.
// Every run creates its own SYNTHETIC organizations, IINs and phones (valid check digit,
// belong to nobody), because awards and the audit log cannot be deleted.
const PASSWORD = 'Correct-Horse-1';

/** A random synthetic IIN of an adult born on 1 January 2007 (2000s century digit). */
function syntheticIin(): string {
  for (;;) {
    const first11 = `0701015${randomInt(0, 10_000).toString().padStart(4, '0')}`;
    const check = iinCheckDigit(first11);
    if (check !== null) {
      return `${first11}${check}`;
    }
  }
}

function syntheticPhone(): string {
  return `+7709${randomInt(0, 10_000_000).toString().padStart(7, '0')}`;
}

function syntheticBin(): string {
  return `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`;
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

describe('Organization events and awards (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let crypto: IdentityCrypto;
  let passwordHash: string;
  const sms = new InMemorySmsSender();
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SMS_SENDER)
      .useValue(sms)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    crypto = app.get(IdentityCrypto);
    passwordHash = await argon2.hash(PASSWORD);
  });

  afterAll(async () => {
    await app.close();
  });

  /** A new organization with one staff account; returns the staff session cookie. */
  async function organizationSession(
    status: OrgStatus,
  ): Promise<{ cookie: string; userId: string }> {
    const suffix = randomUUID().slice(0, 8);
    const organization = await prisma.organization.create({
      data: {
        name: `E2E Org ${suffix}`,
        bin: syntheticBin(),
        type: 'education_center',
        status,
        contact: 'e2e@olympiad.test',
      },
    });
    const login = `e2e-org-${suffix}@eduportfolio.test`;
    const user = await prisma.user.create({
      data: {
        role: 'organization',
        login,
        passwordHash,
        organizationId: organization.id,
      },
    });
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login, password: PASSWORD })
      .expect(200);
    return { cookie: cookieFrom(response), userId: user.id };
  }

  async function createEvent(cookie: string): Promise<OrganizationEvent> {
    const response = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', cookie)
      .send({
        title: `Olympiad ${run}`,
        date: '2026-10-15',
        level: 'regional',
        subject: 'mathematics',
      })
      .expect(201);
    return response.body as OrganizationEvent;
  }

  it('lets a verified organization enter an award that the student sees after registration', async () => {
    const org = await organizationSession('verified');
    const iin = syntheticIin();
    const phone = syntheticPhone();
    const fullName = 'Тестова Айгерим';

    const event = await createEvent(org.cookie);
    // The old body with four fields: the announcement fields come back empty (BE-32).
    expect(event).toEqual({
      id: expect.any(String),
      title: `Olympiad ${run}`,
      date: '2026-10-15',
      level: 'regional',
      subject: 'mathematics',
      description: null,
      registrationUrl: null,
      registrationDeadline: null,
      showInAnnouncements: false,
    });

    const created = await request(app.getHttpServer())
      .post(`/api/events/${event.id}/awards`)
      .set('Cookie', org.cookie)
      .send({
        iin,
        fullName,
        phone,
        type: 'diploma',
        place: 1,
        documentNumber: `E2E-${run}-1`,
      })
      .expect(201);
    const award = created.body as OrganizationAward;
    expect(award).toEqual({
      id: expect.any(String),
      type: 'diploma',
      place: 1,
      documentNumber: `E2E-${run}-1`,
      status: 'active',
      participantName: fullName,
      event: { id: event.id, title: `Olympiad ${run}`, date: '2026-10-15' },
      createdAt: expect.any(String),
    });

    const events = await request(app.getHttpServer())
      .get('/api/events')
      .set('Cookie', org.cookie)
      .expect(200);
    expect((events.body as OrganizationEventsResponse).events).toEqual([event]);

    const awards = await request(app.getHttpServer())
      .get('/api/awards')
      .set('Cookie', org.cookie)
      .expect(200);
    expect((awards.body as OrganizationAwardsResponse).awards).toEqual([award]);

    for (const body of [created.body, awards.body]) {
      const raw = JSON.stringify(body);
      expect(raw).not.toContain(iin);
      expect(raw).not.toContain(phone.slice(1));
    }

    // The unclaimed student record holds only hashes and ciphertext.
    const student = await prisma.student.findUniqueOrThrow({
      where: { iinHash: crypto.hash('iin', iin) },
    });
    expect(student.status).toBe('unclaimed');
    expect(crypto.decrypt(student.iinEncrypted)).toBe(iin);

    const audit = await prisma.auditLog.findMany({
      where: { actorId: org.userId },
    });
    expect(audit.map((entry) => `${entry.entity}:${entry.action}`).sort()).toEqual([
      'award:create',
      'event:create',
      'student:create',
    ]);
    expect(JSON.stringify(audit)).not.toContain(iin);
    expect(JSON.stringify(audit)).not.toContain(phone);
    expect(JSON.stringify(audit)).not.toContain('Айгерим');

    const jobs = await prisma.aiJob.findMany({ where: { awardId: award.id } });
    expect(jobs).toHaveLength(1);
    expect(jobs[0].status).toBe('queued');

    // UC-1: the student registers with the same IIN, name and phone and sees the award.
    const started = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({ iin, fullName: 'ТЕСТОВА  айгерим', phone, password: PASSWORD, consent: true })
      .expect(202);
    const otpId = (started.body as { otpId: string }).otpId;
    const verified = await request(app.getHttpServer())
      .post('/api/auth/verify-otp')
      .send({ otpId, code: sms.codeFor(otpId) })
      .expect(201);
    expect((verified.body as { studentId: string }).studentId).toBe(student.id);

    const mine = await request(app.getHttpServer())
      .get('/api/me/awards')
      .set('Cookie', cookieFrom(verified))
      .expect(200);
    expect((mine.body as StudentAwardsResponse).awards).toEqual([
      expect.objectContaining({
        id: award.id,
        documentNumber: `E2E-${run}-1`,
        status: 'active',
      }),
    ]);

    // A student cannot use the organization endpoints.
    const forbidden = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', cookieFrom(verified))
      .send({ title: 'X', date: '2026-10-15', level: 'school', subject: 'Y' })
      .expect(403);
    expect(forbidden.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'Access denied' },
    });
  });

  it('saves the announcement fields of an event and returns them from POST and GET (BE-32)', async () => {
    const org = await organizationSession('verified');
    const title = `Announced ${run}`;

    const created = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', org.cookie)
      .send({
        title,
        date: '2026-10-15',
        level: 'national',
        subject: 'physics',
        description: '  Final round for grades 9-11 ',
        registrationUrl: ' https://olymp.kz/register?round=final ',
        registrationDeadline: '2026-10-01',
        showInAnnouncements: true,
      })
      .expect(201);
    const expected: OrganizationEvent = {
      id: expect.any(String) as string,
      title,
      date: '2026-10-15',
      level: 'national',
      subject: 'physics',
      description: 'Final round for grades 9-11',
      registrationUrl: 'https://olymp.kz/register?round=final',
      registrationDeadline: '2026-10-01',
      showInAnnouncements: true,
    };
    expect(created.body).toStrictEqual(expected);
    const { id } = created.body as OrganizationEvent;

    // A separate read: what GET returns is what the database holds.
    const listed = await request(app.getHttpServer())
      .get('/api/events')
      .set('Cookie', org.cookie)
      .expect(200);
    const found = (listed.body as OrganizationEventsResponse).events.find((item) => item.id === id);
    expect(found).toStrictEqual({ ...expected, id });

    const row = await prisma.event.findUniqueOrThrow({ where: { id } });
    expect(row.showInAnnouncements).toBe(true);
    expect(row.registrationDeadline?.toISOString()).toBe('2026-10-01T00:00:00.000Z');

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'event', entityId: id, action: 'create' },
    });
    expect(audit.actorId).toBe(org.userId);
    // Only whether the description and the link were filled in; never their text (NFR-5).
    expect(audit.after).toEqual({
      title,
      date: '2026-10-15',
      level: 'national',
      subject: 'physics',
      hasDescription: true,
      hasRegistrationUrl: true,
      registrationDeadline: '2026-10-01',
      showInAnnouncements: true,
    });
    expect(JSON.stringify(audit)).not.toContain('Final round');
    expect(JSON.stringify(audit)).not.toContain('olymp.kz');
  });

  it('refuses an HTTP registration link with 422 and saves nothing (BE-32)', async () => {
    const org = await organizationSession('verified');
    const title = `Insecure link ${run}`;

    const response = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', org.cookie)
      .send({
        title,
        date: '2026-10-15',
        level: 'school',
        subject: 'physics',
        registrationUrl: 'http://olymp.kz/register',
        showInAnnouncements: true,
      })
      .expect(422);
    const error = (response.body as { error: { code: string; message: string } }).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toContain('registrationUrl');
    await expect(prisma.event.count({ where: { title } })).resolves.toBe(0);
  });

  it('rejects a wrong IIN, a repeated document number and mismatching participant data', async () => {
    const org = await organizationSession('verified');
    const event = await createEvent(org.cookie);
    const iin = syntheticIin();
    const participant = {
      iin,
      fullName: 'Тестов Ерлан',
      phone: syntheticPhone(),
      type: 'certificate',
    };
    const post = (body: object): request.Test =>
      request(app.getHttpServer())
        .post(`/api/events/${event.id}/awards`)
        .set('Cookie', org.cookie)
        .send(body);

    const badIin = `${iin.slice(0, 11)}${(Number(iin[11]) + 1) % 10}`;
    const invalid = await post({
      ...participant,
      iin: badIin,
      documentNumber: `E2E-${run}-A`,
    }).expect(422);
    expect((invalid.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(invalid.body)).not.toContain(badIin);

    await post({ ...participant, documentNumber: `E2E-${run}-B` }).expect(201);

    const duplicate = await post({
      ...participant,
      documentNumber: `E2E-${run}-B`,
    }).expect(409);
    expect((duplicate.body as { error: { code: string } }).error.code).toBe('AWARD_EXISTS');

    const mismatch = await post({
      ...participant,
      fullName: 'Другой Человек',
      documentNumber: `E2E-${run}-C`,
    }).expect(409);
    expect((mismatch.body as { error: { code: string } }).error.code).toBe(
      'PARTICIPANT_DATA_MISMATCH',
    );

    await request(app.getHttpServer())
      .post(`/api/events/${randomUUID()}/awards`)
      .set('Cookie', org.cookie)
      .send({ ...participant, documentNumber: `E2E-${run}-D` })
      .expect(404);

    // Only the one valid award was saved.
    const saved = await prisma.award.count({ where: { eventId: event.id } });
    expect(saved).toBe(1);
  });

  it('answers 403 ORGANIZATION_NOT_VERIFIED to an organization that is not verified', async () => {
    const org = await organizationSession('pending');
    const notVerified = {
      error: {
        code: 'ORGANIZATION_NOT_VERIFIED',
        message: 'Organization is not verified',
      },
    };

    const created = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', org.cookie)
      .send({ title: 'X', date: '2026-10-15', level: 'school', subject: 'Y' })
      .expect(403);
    expect(created.body).toEqual(notVerified);

    const listed = await request(app.getHttpServer())
      .get('/api/awards')
      .set('Cookie', org.cookie)
      .expect(403);
    expect(listed.body).toEqual(notVerified);
  });

  it('answers 401 without a session', async () => {
    await request(app.getHttpServer()).get('/api/events').expect(401);
    await request(app.getHttpServer()).get('/api/awards').expect(401);
  });
});
