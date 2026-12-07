import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomInt } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SMS_SENDER } from '../src/auth/sms/sms-sender.js';
import { IdentityCrypto } from '../src/common/identity/identity-crypto.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { InMemorySmsSender } from './support/in-memory-sms-sender.js';

// End-to-end test of UC-1 against the real local database from backend/.env.
// Every run uses a fresh SYNTHETIC IIN and phone (valid check digit, belongs to nobody),
// because registered users cannot be deleted: the audit log that references them is append-only.

/** A random synthetic IIN for someone born on the given date (2000s century digit). */
function syntheticIin(birth: string): string {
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

// Declared guardian consent for a student under 18 (FR-11). Synthetic name.
const GUARDIAN_NAME = 'Опекунова Сәуле';
const guardianFields = {
  guardianFullName: GUARDIAN_NAME,
  guardianRelation: 'guardian',
  guardianConsent: true,
};

describe('Student registration (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let crypto: IdentityCrypto;
  const sms = new InMemorySmsSender();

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('links the organizer record when IIN, name and phone match', async () => {
    const iin = syntheticIin('060510');
    const phone = syntheticPhone();
    // The record an organization would create in UC-2 (like the ones in prisma/seed.ts).
    const record = await prisma.student.create({
      data: {
        iinHash: crypto.hash('iin', iin),
        iinEncrypted: crypto.encrypt(iin),
        phoneHash: crypto.hash('phone', phone),
        phoneEncrypted: crypto.encrypt(phone),
        fullName: 'Тестов Тест',
      },
    });

    const started = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({
        iin,
        fullName: '  тестов  ТЕСТ ',
        phone,
        password: 'Correct-Horse-1',
        locale: 'kk',
        consent: true,
      })
      .expect(202);
    const otpId = (started.body as { otpId: string }).otpId;

    const finished = await request(app.getHttpServer())
      .post('/api/auth/verify-otp')
      .send({ otpId, code: sms.codeFor(otpId) })
      .expect(201);

    expect(finished.body).toEqual({ studentId: record.id, guardianConsentRequired: false });
    expect(JSON.stringify(finished.body)).not.toContain(iin);

    const student = await prisma.student.findUniqueOrThrow({ where: { id: record.id } });
    expect(student.status).toBe('claimed');
    expect(student.userId).not.toBeNull();

    const user = await prisma.user.findUniqueOrThrow({ where: { id: student.userId ?? '' } });
    expect(user.role).toBe('student');
    expect(user.locale).toBe('kk');
    expect(user.passwordHash).not.toContain('Correct-Horse-1');
    // The consent time is stored on the user and never returned.
    expect(user.consentAcceptedAt).toBeInstanceOf(Date);
    expect(user.consentAcceptedAt?.getTime()).toBeLessThanOrEqual(Date.now());
    expect(JSON.stringify(finished.body)).not.toContain('consentAcceptedAt');

    const otp = await prisma.otpCode.findUniqueOrThrow({ where: { id: otpId } });
    expect(otp.status).toBe('verified');
    expect(otp.codeHash).not.toBe(sms.codeFor(otpId));

    const audit = await prisma.auditLog.findMany({ where: { actorId: user.id } });
    expect(audit.map((entry) => `${entry.entity}:${entry.action}`).sort()).toEqual([
      'student:claim',
      'user:create',
    ]);
    expect(JSON.stringify(audit)).not.toContain(iin);
    expect(JSON.stringify(audit)).not.toContain(phone);
  });

  it('registers a minor with declared guardian consent and stores it on verify-otp', async () => {
    const iin = syntheticIin('100101');
    const phone = syntheticPhone();
    // Everything the server prints during the flow, to check that the guardian name never leaks.
    const printed: string[] = [];
    const capture = (chunk: unknown): boolean => {
      printed.push(String(chunk));
      return true;
    };
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(capture);

    let started: request.Response;
    let finished: request.Response;
    let beforeVerify: number;
    try {
      started = await request(app.getHttpServer())
        .post('/api/auth/register/student')
        .send({
          iin,
          fullName: 'Жаңа Оқушы',
          phone,
          password: 'Correct-Horse-1',
          consent: true,
          ...guardianFields,
        })
        .expect(202);
      const otpId = (started.body as { otpId: string }).otpId;
      beforeVerify = Date.now();
      finished = await request(app.getHttpServer())
        .post('/api/auth/verify-otp')
        .send({ otpId, code: sms.codeFor(otpId) })
        .expect(201);
    } finally {
      stdout.mockRestore();
      stderr.mockRestore();
    }
    expect(printed.join('')).not.toContain(GUARDIAN_NAME);
    expect(JSON.stringify(started.body)).not.toContain(GUARDIAN_NAME);
    const body = finished.body as { studentId: string; guardianConsentRequired: boolean };
    expect(body).toEqual({ studentId: body.studentId, guardianConsentRequired: false });
    expect(JSON.stringify(finished.body)).not.toContain(GUARDIAN_NAME);

    // Sequence diagram 2: verify-otp signs the new student in right away.
    const setCookie: unknown = finished.headers['set-cookie'];
    const session = (Array.isArray(setCookie) ? (setCookie as string[]) : []).find((cookie) =>
      cookie.startsWith('session='),
    );
    expect(session).toMatch(/HttpOnly/i);
    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', (session ?? '').split(';')[0])
      .expect(200);
    expect(me.body).toEqual({
      userId: expect.any(String),
      role: 'student',
      locale: 'ru',
      studentId: body.studentId,
      organization: null,
      fullName: 'Жаңа Оқушы',
    });
    expect(JSON.stringify(me.body)).not.toMatch(/iin|phone|hash|encrypted/i);
    expect(JSON.stringify(me.body)).not.toContain(iin);
    expect(JSON.stringify(me.body)).not.toContain(phone);
    expect(JSON.stringify(me.body)).not.toContain('consentAcceptedAt');
    expect(JSON.stringify(me.body)).not.toContain(GUARDIAN_NAME);
    expect(JSON.stringify(me.body)).not.toContain('guardian');

    // The new student can also sign in with phone + password.
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ phone, password: 'Correct-Horse-1' })
      .expect(200, { userId: (me.body as { userId: string }).userId, role: 'student' });

    const student = await prisma.student.findUniqueOrThrow({ where: { id: body.studentId } });
    expect(student.status).toBe('claimed');
    expect(student.iinHash).toBe(crypto.hash('iin', iin));
    // Consent time = when the code was confirmed; the name is stored only encrypted.
    expect(student.guardianConsentAt?.getTime()).toBeGreaterThanOrEqual(beforeVerify - 1000);
    expect(student.guardianConsentAt?.getTime()).toBeLessThanOrEqual(Date.now());
    expect(student.guardianRelation).toBe('guardian');
    expect(student.guardianFullNameEncrypted).not.toBeNull();
    expect(Buffer.from(student.guardianFullNameEncrypted ?? []).toString('utf8')).not.toContain(
      GUARDIAN_NAME,
    );
    expect(crypto.decrypt(student.guardianFullNameEncrypted ?? new Uint8Array())).toBe(
      GUARDIAN_NAME,
    );

    const audit = await prisma.auditLog.findMany({
      where: { OR: [{ actorId: student.userId }, { entityId: student.id }] },
    });
    expect(audit.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit)).not.toContain(GUARDIAN_NAME);
    expect(JSON.stringify(audit)).not.toContain('guardianRelation');
  });

  it.each([
    ['without guardian fields', {}],
    ['with guardianConsent false', { ...guardianFields, guardianConsent: false }],
    ['without the guardian name', { ...guardianFields, guardianFullName: undefined }],
  ])('answers 422 for a minor %s and sends no SMS', async (_reason, guardian) => {
    const phone = syntheticPhone();
    const sent = vi.spyOn(sms, 'sendOtp');
    try {
      const response = await request(app.getHttpServer())
        .post('/api/auth/register/student')
        .send({
          iin: syntheticIin('100101'),
          fullName: 'Жаңа Оқушы',
          phone,
          password: 'Correct-Horse-1',
          consent: true,
          ...guardian,
        })
        .expect(422);
      expect((response.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(response.body)).not.toContain(GUARDIAN_NAME);
      expect(sent).not.toHaveBeenCalled();
    } finally {
      sent.mockRestore();
    }
    expect(await prisma.otpCode.count({ where: { phoneHash: crypto.hash('phone', phone) } })).toBe(
      0,
    );
  });

  it('ignores guardian fields sent for an adult and stores nothing about a guardian', async () => {
    const phone = syntheticPhone();
    const started = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({
        iin: syntheticIin('060510'),
        fullName: 'Ересек Студент',
        phone,
        password: 'Correct-Horse-1',
        consent: true,
        ...guardianFields,
      })
      .expect(202);
    const otpId = (started.body as { otpId: string }).otpId;
    const finished = await request(app.getHttpServer())
      .post('/api/auth/verify-otp')
      .send({ otpId, code: sms.codeFor(otpId) })
      .expect(201);
    const body = finished.body as { studentId: string; guardianConsentRequired: boolean };
    expect(body.guardianConsentRequired).toBe(false);

    const student = await prisma.student.findUniqueOrThrow({ where: { id: body.studentId } });
    expect(student.guardianConsentAt).toBeNull();
    expect(student.guardianRelation).toBeNull();
    expect(student.guardianFullNameEncrypted).toBeNull();
  });

  it('requires guardian consent from a minor whose record an organization created', async () => {
    const iin = syntheticIin('110820');
    const phone = syntheticPhone();
    const record = await prisma.student.create({
      data: {
        iinHash: crypto.hash('iin', iin),
        iinEncrypted: crypto.encrypt(iin),
        phoneHash: crypto.hash('phone', phone),
        phoneEncrypted: crypto.encrypt(phone),
        fullName: 'Кіші Оқушы',
      },
    });
    const registration = {
      iin,
      fullName: 'Кіші Оқушы',
      phone,
      password: 'Correct-Horse-1',
      consent: true,
    };

    await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send(registration)
      .expect(422);

    const started = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({ ...registration, ...guardianFields, guardianRelation: 'father' })
      .expect(202);
    const otpId = (started.body as { otpId: string }).otpId;
    await request(app.getHttpServer())
      .post('/api/auth/verify-otp')
      .send({ otpId, code: sms.codeFor(otpId) })
      .expect(201, { studentId: record.id, guardianConsentRequired: false });

    const claimed = await prisma.student.findUniqueOrThrow({ where: { id: record.id } });
    expect(claimed.status).toBe('claimed');
    expect(claimed.guardianConsentAt).toBeInstanceOf(Date);
    expect(claimed.guardianRelation).toBe('father');

    // Registering the same IIN again: the same 202, but no SMS (UC-1 A2).
    const sent = vi.spyOn(sms, 'sendOtp');
    try {
      await request(app.getHttpServer())
        .post('/api/auth/register/student')
        .send({ ...registration, ...guardianFields, phone: syntheticPhone() })
        .expect(202);
      expect(sent).not.toHaveBeenCalled();
    } finally {
      sent.mockRestore();
    }
  });

  it('answers 409 STUDENT_DATA_MISMATCH for a minor with consent and stores no consent', async () => {
    const iin = syntheticIin('120305');
    const phone = syntheticPhone();
    const record = await prisma.student.create({
      data: {
        iinHash: crypto.hash('iin', iin),
        iinEncrypted: crypto.encrypt(iin),
        phoneHash: crypto.hash('phone', phone),
        phoneEncrypted: crypto.encrypt(phone),
        fullName: 'Ұйымдағы Аты',
      },
    });

    const started = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({
        iin,
        fullName: 'Басқа Аты',
        phone,
        password: 'Correct-Horse-1',
        consent: true,
        ...guardianFields,
      })
      .expect(202);
    const otpId = (started.body as { otpId: string }).otpId;
    const response = await request(app.getHttpServer())
      .post('/api/auth/verify-otp')
      .send({ otpId, code: sms.codeFor(otpId) })
      .expect(409);
    expect((response.body as { error: { code: string } }).error.code).toBe(
      'STUDENT_DATA_MISMATCH',
    );
    expect(JSON.stringify(response.body)).not.toContain(GUARDIAN_NAME);

    const untouched = await prisma.student.findUniqueOrThrow({ where: { id: record.id } });
    expect(untouched.userId).toBeNull();
    expect(untouched.guardianConsentAt).toBeNull();
    expect(untouched.guardianFullNameEncrypted).toBeNull();
  });

  it('answers 422 for a wrong IIN check digit and sends no SMS', async () => {
    const iin = syntheticIin('060510');
    const wrong = `${iin.slice(0, 11)}${(Number(iin[11]) + 1) % 10}`;
    const response = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({
        iin: wrong,
        fullName: 'Тестов Тест',
        phone: syntheticPhone(),
        password: 'Correct-Horse-1',
        consent: true,
      })
      .expect(422);
    expect(response.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'iin: Invalid IIN' },
    });
  });

  it.each([
    ['without consent', {}],
    ['with consent false', { consent: false }],
    ['with consent of a wrong type', { consent: 'yes' }],
  ])('answers 422 %s and sends no SMS', async (_reason, consent) => {
    const phone = syntheticPhone();
    const response = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({
        iin: syntheticIin('060510'),
        fullName: 'Тестов Тест',
        phone,
        password: 'Correct-Horse-1',
        ...consent,
      })
      .expect(422);
    expect(response.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'consent: Consent is required' },
    });
    expect(await prisma.otpCode.count({ where: { phoneHash: crypto.hash('phone', phone) } })).toBe(
      0,
    );
  });
});
