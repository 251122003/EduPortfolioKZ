import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { MeResponse } from '../src/auth/auth.types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type {
  OrganizationRegisteredResponse,
  RegisterOrganizationRequest,
} from '../src/organizations/organizations.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// End-to-end test of organization registration (FR-1, BE-21) against the real local database.
// Needs the demo data (`npx prisma db seed`) for the admin account and the taken staff email.
// Every run uses SYNTHETIC BINs (starting with 9) and emails, and never touches the seed rows.
const ADMIN_LOGIN = 'admin@eduportfolio.test';
const SEED_ORG_LOGIN = 'org@eduportfolio.test';
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Password-2026';
const PASSWORD = `Org-Secret-${randomUUID()}`;
const URL = '/api/organizations';

function syntheticBin(): string {
  return `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`;
}

function newRequest(
  overrides: Partial<RegisterOrganizationRequest> = {},
): RegisterOrganizationRequest {
  return {
    name: `E2E School ${randomUUID().slice(0, 8)}`,
    bin: syntheticBin(),
    type: 'school',
    contact: 'Director, room 12',
    email: `E2E-${randomUUID()}@Org.Test`,
    password: PASSWORD,
    ...overrides,
  };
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

describe('Organization registration (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  // Everything the server writes to stdout/stderr while the tests run.
  const output: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    for (const stream of [process.stdout, process.stderr]) {
      const original = stream.write.bind(stream);
      vi.spyOn(stream, 'write').mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
        output.push(String(chunk));
        return (original as (...args: unknown[]) => boolean)(chunk, ...rest);
      }) as typeof stream.write);
    }
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  function register(body: unknown): request.Test {
    return request(app.getHttpServer())
      .post(URL)
      .send(body as object);
  }

  it('creates a pending organization and its staff user, with audit entries', async () => {
    const body = newRequest();
    const response = await register(body).expect(201);
    const created = response.body as OrganizationRegisteredResponse;
    expect(Object.keys(created).sort()).toEqual(['id', 'status']);
    expect(created.status).toBe('pending');
    expect(JSON.stringify(response.body)).not.toContain(PASSWORD);

    const organization = await prisma.organization.findUnique({ where: { id: created.id } });
    expect(organization).toMatchObject({
      name: body.name,
      bin: body.bin,
      type: 'school',
      status: 'pending',
      contact: body.contact,
    });
    const users = await prisma.user.findMany({ where: { organizationId: created.id } });
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ role: 'organization', login: body.email.toLowerCase() });
    expect(users[0].passwordHash).toMatch(/^\$argon2/);

    const entries = await prisma.auditLog.findMany({
      where: { entityId: { in: [created.id, users[0].id] } },
      orderBy: { createdAt: 'asc' },
    });
    expect(entries).toHaveLength(2);
    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actorId: users[0].id,
          entity: 'organization',
          entityId: created.id,
          action: 'create',
          after: { name: body.name, bin: body.bin, type: 'school', status: 'pending' },
        }),
        expect.objectContaining({
          actorId: users[0].id,
          entity: 'user',
          entityId: users[0].id,
          action: 'create',
          after: { role: 'organization', organizationId: created.id },
        }),
      ]),
    );
    const logged = JSON.stringify(entries);
    expect(logged).not.toContain(PASSWORD);
    expect(logged).not.toContain('argon2');
    expect(logged).not.toContain(body.email.toLowerCase());
  });

  it('answers 409 ORGANIZATION_BIN_EXISTS for a repeated BIN and saves nothing', async () => {
    const first = newRequest();
    await register(first).expect(201);
    const second = newRequest({ bin: first.bin });
    const response = await register(second).expect(409);
    expect(response.body).toEqual({
      error: {
        code: 'ORGANIZATION_BIN_EXISTS',
        message: 'An organization with this BIN is already registered',
      },
    });
    expect(await prisma.user.count({ where: { login: second.email.toLowerCase() } })).toBe(0);
    expect(await prisma.organization.count({ where: { name: second.name } })).toBe(0);
  });

  it('answers 409 LOGIN_EXISTS for a taken email and rolls the organization back', async () => {
    const body = newRequest({ email: SEED_ORG_LOGIN.toUpperCase() });
    const response = await register(body).expect(409);
    expect(response.body).toEqual({
      error: { code: 'LOGIN_EXISTS', message: 'This email is already in use' },
    });
    expect(await prisma.organization.count({ where: { bin: body.bin } })).toBe(0);
  });

  it('answers 422 VALIDATION_ERROR for a bad BIN, type, email or an empty password', async () => {
    const bad: Partial<Record<keyof RegisterOrganizationRequest, unknown>>[] = [
      { bin: '12345' },
      { bin: '12345678901A' },
      { type: 'education_center' },
      { email: 'not-an-email' },
      { password: '' },
      { contact: '+7 701 000 00 01' },
    ];
    for (const overrides of bad) {
      const name = `E2E Invalid ${randomUUID().slice(0, 8)}`;
      const body = { ...newRequest({ name }), ...overrides };
      const response = await register(body).expect(422);
      const error = (response.body as { error: { code: string; message: string } }).error;
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(response.body)).not.toContain(PASSWORD);
      expect(await prisma.organization.count({ where: { name } })).toBe(0);
    }
  });

  it('lets the new organization sign in, but not create events until the admin verifies it', async () => {
    const body = newRequest();
    const created = (await register(body).expect(201)).body as OrganizationRegisteredResponse;

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login: body.email, password: PASSWORD })
      .expect(200);
    expect(JSON.stringify(login.body)).not.toContain(PASSWORD);
    const cookie = cookieFrom(login);

    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', cookie)
      .expect(200);
    expect((me.body as MeResponse).organization).toEqual({
      id: created.id,
      name: body.name,
      status: 'pending',
    });

    const event = { title: 'E2E Olympiad', date: '2026-10-15', level: 'school', subject: 'math' };
    const forbidden = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', cookie)
      .send(event)
      .expect(403);
    expect(forbidden.body).toEqual({
      error: { code: 'ORGANIZATION_NOT_VERIFIED', message: 'Organization is not verified' },
    });

    const admin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login: ADMIN_LOGIN, password: SEED_PASSWORD })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/admin/organizations/${created.id}`)
      .set('Cookie', cookieFrom(admin))
      .send({ status: 'verified' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', cookie)
      .send(event)
      .expect(201);
  });

  it('never writes the password to the server output', () => {
    expect(output.join('')).not.toContain(PASSWORD);
  });
});
