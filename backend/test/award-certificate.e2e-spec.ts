import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { IdentityCrypto } from '../src/common/identity/identity-crypto.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// End-to-end test of GET /api/me/awards/:id/certificate.pdf (BE-33) against the real local
// database from backend/.env. Every run creates its own SYNTHETIC organization, students and
// awards, because awards, links and the audit log are never deleted.
// Rate limits are very high here (vitest.config.e2e.ts).
const PASSWORD = 'Correct-Horse-1';
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A synthetic IIN of someone born on `birth` (YYMMDD, 2000s): 2006 is an adult, 2011 a minor.
 * Birth dates differ from the other e2e files, and createStudent skips an IIN already in the
 * database: test students are never deleted, and each date has only 10 000 numbers.
 */
function syntheticIin(birth = '060315'): string {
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

/** Supertest parser that keeps a binary body as a Buffer. */
function binary(
  res: request.Response,
  callback: (error: Error | null, body: Buffer) => void,
): void {
  // In Node, superagent hands the parser the raw http.IncomingMessage; its types do not say so.
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => callback(null, Buffer.concat(chunks)));
}

interface TestStudent {
  id: string;
  iin: string;
  phone: string;
  cookie: string;
}

describe('Award confirmation PDF (e2e)', () => {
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
        name: `E2E PDF Center ${run}`,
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
        login: `e2e-pdf-${run}@eduportfolio.test`,
        passwordHash,
        organizationId,
      },
    });
    staffId = staff.id;
    const event = await prisma.event.create({
      data: {
        organizationId,
        title: `PDF Olympiad ${run}`,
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
    let iin = syntheticIin(birth);
    while ((await prisma.student.count({ where: { iinHash: crypto.hash('iin', iin) } })) > 0) {
      iin = syntheticIin(birth);
    }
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
        fullName: 'УР»С–Р±РµРєРѕРІР° Р“ТЇР»РЅТ±СЂ',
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
    status: 'active' | 'corrected' | 'revoked' = 'active',
  ): Promise<string> {
    const award = await prisma.award.create({
      data: {
        organizationId,
        eventId,
        studentId,
        place: 1,
        type: 'diploma',
        documentNumber: `PDF-${run}-${doc}`,
        status,
        createdBy: staffId,
      },
    });
    return award.id;
  }

  function download(cookie: string, awardId: string, query = ''): request.Test {
    return request(app.getHttpServer())
      .get(`/api/me/awards/${awardId}/certificate.pdf${query}`)
      .set('Cookie', cookie)
      .buffer(true)
      .parse(binary);
  }

  it('returns a PDF of an own award and makes a 365-day share link to it', async () => {
    const student = await createStudent();
    const award = await createAward(student.id, 'OWN', 'corrected');
    const before = Date.now();

    const response = await download(student.cookie, award, '?lang=kk').expect(200);

    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="EduPortfolio-PDF-${run}-OWN.pdf"`,
    );
    expect(response.headers['cache-control']).toBe('no-store');
    const pdf = response.body as Buffer;
    const raw = pdf.toString('latin1');
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw).not.toContain(student.iin);
    expect(raw).not.toContain(student.phone.slice(1));
    expect(raw).not.toContain(student.id);

    // The QR link is an ordinary share link: only the hash is stored, the audit is the usual one.
    const links = await prisma.shareLink.findMany({
      where: { studentId: student.id },
      include: { awards: true },
    });
    expect(links).toHaveLength(1);
    const [link] = links;
    expect(link.awards.map((item) => item.awardId)).toEqual([award]);
    expect(link.revokedAt).toBeNull();
    const days = (link.expiresAt.getTime() - before) / DAY_MS;
    expect(days).toBeGreaterThan(364.9);
    expect(days).toBeLessThan(365.1);
    expect(raw).toMatch(/\/URI \(http[^)]*\/v\/[A-Za-z0-9_-]{43}\)/);

    const audit = await prisma.auditLog.findMany({
      where: { entity: 'share_link', entityId: link.id },
    });
    expect(audit.map((entry) => entry.action)).toEqual(['create']);

    // The student sees the new link in "My links".
    const listed = await request(app.getHttpServer())
      .get('/api/me/share-links')
      .set('Cookie', student.cookie)
      .expect(200);
    expect(listed.body).toMatchObject({
      links: [{ id: link.id, awardIds: [award], status: 'active' }],
    });
  });

  it('answers 404 for another student award and for an unknown award', async () => {
    const me = await createStudent();
    const other = await createStudent();
    const foreign = await createAward(other.id, 'FOREIGN');

    const response = await download(me.cookie, foreign).expect(404);
    expect(JSON.parse(response.body.toString())).toEqual({
      error: { code: 'NOT_FOUND', message: 'Award not found' },
    });
    await download(me.cookie, randomUUID()).expect(404);
    expect(await prisma.shareLink.count({ where: { studentId: me.id } })).toBe(0);
    expect(await prisma.shareLink.count({ where: { studentId: other.id } })).toBe(0);
  });

  it('answers 409 AWARD_REVOKED for a revoked award and makes no link', async () => {
    const student = await createStudent();
    const award = await createAward(student.id, 'REVOKED', 'revoked');

    const response = await download(student.cookie, award).expect(409);
    expect(JSON.parse(response.body.toString())).toEqual({
      error: { code: 'AWARD_REVOKED', message: 'The award is revoked' },
    });
    expect(await prisma.shareLink.count({ where: { studentId: student.id } })).toBe(0);
  });

  it('answers 403 GUARDIAN_CONSENT_REQUIRED to a minor without consent', async () => {
    const student = await createStudent('110315');
    const award = await createAward(student.id, 'MINOR');

    const response = await download(student.cookie, award).expect(403);
    expect(JSON.parse(response.body.toString())).toMatchObject({
      error: { code: 'GUARDIAN_CONSENT_REQUIRED' },
    });
    expect(await prisma.shareLink.count({ where: { studentId: student.id } })).toBe(0);
  });

  it('answers 422 for an id that is not a UUID or an unknown language', async () => {
    const student = await createStudent();
    const award = await createAward(student.id, 'LANG');

    await download(student.cookie, 'not-a-uuid').expect(422);
    await download(student.cookie, award, '?lang=en').expect(422);
  });

  it('answers 401 without a session', async () => {
    await request(app.getHttpServer())
      .get(`/api/me/awards/${randomUUID()}/certificate.pdf`)
      .expect(401);
  });
});
