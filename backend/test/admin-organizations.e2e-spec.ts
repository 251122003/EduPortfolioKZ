import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type {
  AdminOrganization,
  AdminOrganizationsResponse,
} from '../src/admin/admin-organizations.types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { IdentityCrypto, normalizePhone } from '../src/common/identity/identity-crypto.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// End-to-end test of the admin organization endpoints (BE-09) against the real local database.
// Needs the demo data (`npx prisma db seed`) for the admin and organization accounts.
// Every run creates its own SYNTHETIC pending organizations and never touches the seed ones,
// because the audit log cannot be deleted.
const ADMIN_LOGIN = 'admin@eduportfolio.test';
const ORG_LOGIN = 'org@eduportfolio.test';
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Password-2026';
const SEED_PENDING_BIN = '260140000002';
const STUDENT_PASSWORD = 'Correct-Horse-1';
const LIST = '/api/admin/organizations';

function syntheticBin(): string {
  return `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`;
}

function syntheticIin(): string {
  for (;;) {
    const first11 = `070101${randomInt(0, 100_000).toString().padStart(5, '0')}`;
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

describe('Admin organizations (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let adminCookie: string;
  let adminId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login: ADMIN_LOGIN, password: SEED_PASSWORD })
      .expect(200);
    adminCookie = cookieFrom(login);
    adminId = (login.body as { userId: string }).userId;
  });

  afterAll(async () => {
    await app.close();
  });

  async function createPendingOrganization(): Promise<string> {
    const organization = await prisma.organization.create({
      data: {
        name: `E2E Pending ${randomUUID().slice(0, 8)}`,
        bin: syntheticBin(),
        type: 'school',
        status: 'pending',
        contact: 'e2e@pending.test',
      },
    });
    return organization.id;
  }

  /** A claimed student with a password, signed in with phone + password. */
  async function studentCookie(): Promise<string> {
    const crypto = app.get(IdentityCrypto);
    const iin = syntheticIin();
    const phone = normalizePhone(syntheticPhone());
    if (phone === null) {
      throw new Error('Bad synthetic phone');
    }
    const user = await prisma.user.create({
      data: { role: 'student', passwordHash: await argon2.hash(STUDENT_PASSWORD) },
    });
    await prisma.student.create({
      data: {
        userId: user.id,
        status: 'claimed',
        iinHash: crypto.hash('iin', iin),
        iinEncrypted: crypto.encrypt(iin),
        phoneHash: crypto.hash('phone', phone),
        phoneEncrypted: crypto.encrypt(phone),
        fullName: 'Тестов Тест',
      },
    });
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ phone, password: STUDENT_PASSWORD })
      .expect(200);
    return cookieFrom(login);
  }

  async function organizationCookie(): Promise<string> {
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login: ORG_LOGIN, password: SEED_PASSWORD })
      .expect(200);
    return cookieFrom(login);
  }

  function statusChanges(organizationId: string): Promise<number> {
    return prisma.auditLog.count({
      where: { entity: 'organization', entityId: organizationId, action: 'status_change' },
    });
  }

  it('lists organizations for the admin, pending first, without extra fields', async () => {
    const id = await createPendingOrganization();
    const response = await request(app.getHttpServer())
      .get(LIST)
      .set('Cookie', adminCookie)
      .expect(200);
    const body = response.body as AdminOrganizationsResponse;

    const own = body.organizations.find((o) => o.id === id);
    expect(own?.status).toBe('pending');
    for (const organization of body.organizations) {
      expect(Object.keys(organization).sort()).toEqual(['createdAt', 'id', 'name', 'status']);
    }
    const firstOther = body.organizations.findIndex((o) => o.status !== 'pending');
    const lastPending = body.organizations.map((o) => o.status).lastIndexOf('pending');
    if (firstOther !== -1) {
      expect(lastPending).toBeLessThan(firstOther);
    }
  });

  it('answers 403 FORBIDDEN to a student and an organization', async () => {
    const id = await createPendingOrganization();
    for (const cookie of [await studentCookie(), await organizationCookie()]) {
      const list = await request(app.getHttpServer()).get(LIST).set('Cookie', cookie).expect(403);
      expect(list.body).toEqual({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      await request(app.getHttpServer())
        .patch(`${LIST}/${id}`)
        .set('Cookie', cookie)
        .send({ status: 'verified' })
        .expect(403);
    }
    expect((await prisma.organization.findUnique({ where: { id } }))?.status).toBe('pending');
  });

  it('answers 401 UNAUTHORIZED without a session', async () => {
    const id = await createPendingOrganization();
    const list = await request(app.getHttpServer()).get(LIST).expect(401);
    expect(list.body).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Sign in required' } });
    await request(app.getHttpServer())
      .patch(`${LIST}/${id}`)
      .send({ status: 'verified' })
      .expect(401);
  });

  it('verifies a pending organization, writes the audit log and refuses a second time', async () => {
    const id = await createPendingOrganization();
    const response = await request(app.getHttpServer())
      .patch(`${LIST}/${id}`)
      .set('Cookie', adminCookie)
      .send({ status: 'verified' })
      .expect(200);
    const body = response.body as AdminOrganization;
    expect(body).toMatchObject({ id, status: 'verified' });
    expect(Object.keys(body).sort()).toEqual(['createdAt', 'id', 'name', 'status']);
    expect((await prisma.organization.findUnique({ where: { id } }))?.status).toBe('verified');

    const entries = await prisma.auditLog.findMany({
      where: { entity: 'organization', entityId: id },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId: adminId,
      action: 'status_change',
      before: { status: 'pending' },
      after: { status: 'verified' },
    });

    const again = await request(app.getHttpServer())
      .patch(`${LIST}/${id}`)
      .set('Cookie', adminCookie)
      .send({ status: 'verified' })
      .expect(409);
    expect(again.body).toEqual({
      error: {
        code: 'ORGANIZATION_STATUS_CONFLICT',
        message: 'Only a pending organization can be verified',
      },
    });
    expect(await statusChanges(id)).toBe(1);
  });

  it('answers 409 for any transition other than pending -> verified', async () => {
    const id = await createPendingOrganization();
    const response = await request(app.getHttpServer())
      .patch(`${LIST}/${id}`)
      .set('Cookie', adminCookie)
      .send({ status: 'rejected' })
      .expect(409);
    expect((response.body as { error: { code: string } }).error.code).toBe(
      'ORGANIZATION_STATUS_CONFLICT',
    );
    expect((await prisma.organization.findUnique({ where: { id } }))?.status).toBe('pending');
    expect(await statusChanges(id)).toBe(0);
  });

  it('answers 404 for an unknown id and 422 for a bad id or status', async () => {
    const unknown = await request(app.getHttpServer())
      .patch(`${LIST}/${randomUUID()}`)
      .set('Cookie', adminCookie)
      .send({ status: 'verified' })
      .expect(404);
    expect(unknown.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Organization not found' },
    });
    await request(app.getHttpServer())
      .patch(`${LIST}/not-a-uuid`)
      .set('Cookie', adminCookie)
      .send({ status: 'verified' })
      .expect(422);
    const id = await createPendingOrganization();
    await request(app.getHttpServer())
      .patch(`${LIST}/${id}`)
      .set('Cookie', adminCookie)
      .send({ status: 'approved' })
      .expect(422);
  });

  it('has the pending demo organization from the seed', async () => {
    const seeded = await prisma.organization.findMany({ where: { bin: SEED_PENDING_BIN } });
    expect(seeded).toHaveLength(1);
    expect(seeded[0].name).toBe('Demo Pending School');
    // It stays pending until an admin verifies it; that verification is in the audit log.
    const expected = (await statusChanges(seeded[0].id)) === 0 ? 'pending' : 'verified';
    expect(seeded[0].status).toBe(expected);
  });
});
