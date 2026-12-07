import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { IdentityCrypto } from '../src/common/identity/identity-crypto.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import type {
  ShareLinkCreatedResponse,
  StudentShareLinksResponse,
  VerificationResponse,
} from '../src/share-links/share-links.types.js';

// End-to-end test of UC-3 (FR-13 – FR-17) against the real local database from backend/.env.
// Every run creates its own SYNTHETIC organization, students and awards (valid check digits,
// fictional phones), because awards, links and the audit log are never deleted.
// Rate limits are very high here (vitest.config.e2e.ts); the strict limit on /v/:token
// is checked in rate-limit.e2e-spec.ts.
const PASSWORD = 'Correct-Horse-1';

/** A synthetic IIN of someone born on `birth` (YYMMDD, 2000s): 2007 is an adult, 2010 a minor. */
function syntheticIin(birth = '070101'): string {
  for (;;) {
    const first11 = `${birth}5${randomInt(0, 10_000).toString().padStart(4, '0')}`;
    const check = iinCheckDigit(first11);
    if (check !== null) {
      return `${first11}${check}`;
    }
  }
}

function syntheticPhone(): string {
  return `+7709${randomInt(0, 10_000_000).toString().padStart(7, '0')}`;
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

function tokenOf(url: string): string {
  const token = url.split('/v/')[1];
  if (token === undefined) {
    throw new Error('No token in the url');
  }
  return token;
}

interface TestStudent {
  id: string;
  iin: string;
  phone: string;
  cookie: string;
}

describe('Share links and public verification (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let crypto: IdentityCrypto;
  let passwordHash: string;
  let organizationId: string;
  let staffId: string;
  let eventId: string;
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    crypto = app.get(IdentityCrypto);
    passwordHash = await argon2.hash(PASSWORD);

    const organization = await prisma.organization.create({
      data: {
        name: `E2E Share Center ${run}`,
        bin: `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`,
        type: 'education_center',
        status: 'verified',
        contact: 'e2e@olympiad.test',
      },
    });
    organizationId = organization.id;
    const staff = await prisma.user.create({
      data: {
        role: 'organization',
        login: `e2e-share-${run}@eduportfolio.test`,
        passwordHash,
        organizationId,
      },
    });
    staffId = staff.id;
    const event = await prisma.event.create({
      data: {
        organizationId,
        title: `Share Olympiad ${run}`,
        eventDate: new Date('2026-10-15'),
        level: 'national',
        subject: 'mathematics',
      },
    });
    eventId = event.id;
  });

  afterAll(async () => {
    await app.close();
  });

  /** A claimed student with a password, signed in by phone. */
  async function createStudent(birth?: string): Promise<TestStudent> {
    const iin = syntheticIin(birth);
    const phone = syntheticPhone();
    const user = await prisma.user.create({ data: { role: 'student', passwordHash } });
    const student = await prisma.student.create({
      data: {
        userId: user.id,
        status: 'claimed',
        iinHash: crypto.hash('iin', iin),
        iinEncrypted: crypto.encrypt(iin),
        phoneHash: crypto.hash('phone', phone),
        phoneEncrypted: crypto.encrypt(phone),
        fullName: 'Тестова Дана',
      },
    });
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ phone, password: PASSWORD })
      .expect(200);
    return { id: student.id, iin, phone, cookie: cookieFrom(login) };
  }

  async function createAward(
    studentId: string,
    doc: string,
    status: 'active' | 'revoked' = 'active',
  ): Promise<string> {
    const award = await prisma.award.create({
      data: {
        organizationId,
        eventId,
        studentId,
        place: 1,
        type: 'diploma',
        documentNumber: `SHARE-${run}-${doc}`,
        status,
        createdBy: staffId,
      },
    });
    return award.id;
  }

  function createLink(cookie: string, body: object): request.Test {
    return request(app.getHttpServer())
      .post('/api/me/share-links')
      .set('Cookie', cookie)
      .send(body);
  }

  function verify(token: string): request.Test {
    return request(app.getHttpServer()).get(`/api/v/${token}`);
  }

  it('creates a link that a verifier opens without signing in, storing only the token hash', async () => {
    const student = await createStudent();
    const first = await createAward(student.id, 'A');
    const second = await createAward(student.id, 'B');

    const created = await createLink(student.cookie, {
      awardIds: [first, second],
      expiresInDays: 10,
    }).expect(201);
    const body = created.body as ShareLinkCreatedResponse;
    expect(body.url).toMatch(/\/v\/[A-Za-z0-9_-]{43}$/);
    const token = tokenOf(body.url);

    const stored = await prisma.shareLink.findUniqueOrThrow({
      where: { id: body.id },
      include: { awards: true },
    });
    expect(stored.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(stored.tokenHash).not.toContain(token);
    expect(stored.studentId).toBe(student.id);
    expect(stored.awards.map((a) => a.awardId).sort()).toEqual([first, second].sort());
    expect(stored.expiresAt.toISOString()).toBe(body.expiresAt);

    const audit = await prisma.auditLog.findMany({
      where: { entity: 'share_link', entityId: body.id },
    });
    expect(audit.map((entry) => entry.action)).toEqual(['create']);
    expect(JSON.stringify(audit)).not.toContain(token);
    expect(JSON.stringify(audit)).not.toContain(stored.tokenHash);

    const listed = await request(app.getHttpServer())
      .get('/api/me/share-links')
      .set('Cookie', student.cookie)
      .expect(200);
    const links = (listed.body as StudentShareLinksResponse).links;
    expect(links).toEqual([
      {
        id: body.id,
        status: 'active',
        awardIds: [first, second].sort(),
        createdAt: expect.any(String),
        expiresAt: body.expiresAt,
        revokedAt: null,
      },
    ]);
    expect(JSON.stringify(listed.body)).not.toContain(token);

    const page = await verify(token).expect(200);
    const result = page.body as VerificationResponse;
    expect(result.studentName).toBe('Тестова Дана');
    expect(result.expiresAt).toBe(body.expiresAt);
    expect(result.awards).toHaveLength(2);
    expect(result.awards[0]).toEqual({
      type: 'diploma',
      place: 1,
      documentNumber: expect.stringMatching(new RegExp(`^SHARE-${run}-[AB]$`)),
      status: 'active',
      event: {
        title: `Share Olympiad ${run}`,
        subject: 'mathematics',
        date: '2026-10-15',
        level: 'national',
      },
      organization: { name: `E2E Share Center ${run}`, status: 'verified' },
    });
    const raw = JSON.stringify(page.body);
    expect(raw).not.toContain(student.iin);
    expect(raw).not.toContain(student.phone.slice(1));
    expect(raw).not.toContain(student.id);
    expect(raw).not.toContain(first);

    // UC-3 A3: an award revoked after the link was made is shown with its status.
    await prisma.award.update({ where: { id: first }, data: { status: 'revoked' } });
    const again = await verify(token).expect(200);
    const statuses = (again.body as VerificationResponse).awards
      .map((award) => [award.documentNumber, award.status])
      .sort(([a], [b]) => a.localeCompare(b));
    expect(statuses).toEqual([
      [`SHARE-${run}-A`, 'revoked'],
      [`SHARE-${run}-B`, 'active'],
    ]);
  });

  it('refuses revoked, foreign and missing awards with 422', async () => {
    const student = await createStudent();
    const other = await createStudent();
    const own = await createAward(student.id, 'OWN');
    const revoked = await createAward(student.id, 'REV', 'revoked');
    const foreign = await createAward(other.id, 'FOREIGN');

    for (const awardIds of [[own, revoked], [own, foreign], [randomUUID()]]) {
      const response = await createLink(student.cookie, { awardIds }).expect(422);
      expect((response.body as { error: { code: string } }).error.code).toBe(
        'AWARDS_NOT_SHAREABLE',
      );
    }
    const empty = await createLink(student.cookie, { awardIds: [] }).expect(422);
    expect((empty.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    await createLink(student.cookie, { awardIds: [own], expiresInDays: 366 }).expect(422);

    expect(await prisma.shareLink.count({ where: { studentId: student.id } })).toBe(0);
  });

  it('refuses a minor without guardian consent with 403 and creates nothing (FR-11)', async () => {
    const student = await createStudent('100101');
    const award = await createAward(student.id, 'MINOR');

    const refused = await createLink(student.cookie, { awardIds: [award] }).expect(403);
    expect(refused.body).toEqual({
      error: {
        code: 'GUARDIAN_CONSENT_REQUIRED',
        message: 'Guardian consent is required to share awards',
      },
    });
    expect(JSON.stringify(refused.body)).not.toContain(student.iin);
    expect(await prisma.shareLink.count({ where: { studentId: student.id } })).toBe(0);

    const listed = await request(app.getHttpServer())
      .get('/api/me/share-links')
      .set('Cookie', student.cookie)
      .expect(200);
    expect(listed.body).toEqual({ links: [] });
  });

  it('revokes a link: the page answers 410 at once, a repeat is 204, a foreign link 404', async () => {
    const student = await createStudent();
    const other = await createStudent();
    const award = await createAward(student.id, 'R');
    const created = await createLink(student.cookie, { awardIds: [award] }).expect(201);
    const body = created.body as ShareLinkCreatedResponse;
    const token = tokenOf(body.url);
    await verify(token).expect(200);

    await request(app.getHttpServer())
      .delete(`/api/me/share-links/${body.id}`)
      .set('Cookie', other.cookie)
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/me/share-links/${body.id}`)
      .set('Cookie', student.cookie)
      .expect(204);
    const gone = await verify(token).expect(410);
    expect(gone.body).toEqual({
      error: { code: 'SHARE_LINK_GONE', message: 'The link is no longer valid' },
    });

    await request(app.getHttpServer())
      .delete(`/api/me/share-links/${body.id}`)
      .set('Cookie', student.cookie)
      .expect(204);
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'share_link', entityId: body.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.map((entry) => entry.action)).toEqual(['create', 'revoke']);

    const listed = await request(app.getHttpServer())
      .get('/api/me/share-links')
      .set('Cookie', student.cookie)
      .expect(200);
    expect((listed.body as StudentShareLinksResponse).links[0].status).toBe('revoked');
    // The row stays: links are revoked, not deleted.
    expect(await prisma.shareLink.count({ where: { id: body.id } })).toBe(1);
  });

  it('answers 410 for an expired link and 404 for an unknown token', async () => {
    const student = await createStudent();
    const award = await createAward(student.id, 'EXP');
    const token = `expired-${randomUUID()}`;
    const createdAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await prisma.shareLink.create({
      data: {
        studentId: student.id,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        createdAt,
        expiresAt: new Date(createdAt.getTime() + 24 * 60 * 60 * 1000),
        awards: { create: [{ awardId: award }] },
      },
    });

    const expired = await verify(token).expect(410);
    expect((expired.body as { error: { code: string } }).error.code).toBe('SHARE_LINK_GONE');

    const unknown = await verify(`unknown-${randomUUID()}`).expect(404);
    expect(unknown.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });

  it('keeps /me/share-links for students only', async () => {
    await request(app.getHttpServer()).get('/api/me/share-links').expect(401);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login: `e2e-share-${run}@eduportfolio.test`, password: PASSWORD })
      .expect(200);
    const forbidden = await request(app.getHttpServer())
      .post('/api/me/share-links')
      .set('Cookie', cookieFrom(login))
      .send({ awardIds: [randomUUID()] })
      .expect(403);
    expect(forbidden.body).toEqual({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
  });
});
