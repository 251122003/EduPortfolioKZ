import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { OrgStatus } from '../src/generated/prisma/client.js';
import type {
  PublicOrganization,
  PublicOrganizationsResponse,
} from '../src/organizations/organizations.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// End-to-end test of the public organization endpoints (FE-28) against the real local database.
// No session is used. Every run creates its own SYNTHETIC organizations, a staff user and events
// directly in the database (no audit entries, no awards) and removes them afterwards.
const URL = '/api/organizations';

function syntheticBin(): string {
  return `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`;
}

describe('Public organizations (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const created: string[] = [];
  let verified: { id: string; bin: string };
  let pending: { id: string };
  const staffLogin = `staff-${run}@public-org.test`;

  async function createOrganization(
    name: string,
    status: OrgStatus,
  ): Promise<{ id: string; bin: string }> {
    const organization = await prisma.organization.create({
      data: {
        name,
        bin: syntheticBin(),
        type: 'organizer',
        contact: `info-${run}@center.test`,
        status,
      },
      select: { id: true, bin: true },
    });
    created.push(organization.id);
    return organization;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    verified = await createOrganization(`E2E Public Center ${run}`, 'verified');
    pending = await createOrganization(`E2E Pending Center ${run}`, 'pending');
    await prisma.user.create({
      data: {
        role: 'organization',
        login: staffLogin,
        passwordHash: 'not-a-real-hash',
        organizationId: verified.id,
      },
    });
    await prisma.event.createMany({
      data: [
        {
          organizationId: verified.id,
          title: 'Older Olympiad',
          subject: 'physics',
          eventDate: new Date('2025-03-01'),
          level: 'school',
        },
        {
          organizationId: verified.id,
          title: 'Newer Olympiad',
          subject: 'chemistry',
          eventDate: new Date('2026-04-20'),
          level: 'national',
        },
        {
          organizationId: pending.id,
          title: 'Hidden Olympiad',
          subject: 'biology',
          eventDate: new Date('2026-05-01'),
          level: 'regional',
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.event.deleteMany({ where: { organizationId: { in: created } } });
    await prisma.user.deleteMany({ where: { organizationId: { in: created } } });
    await prisma.organization.deleteMany({ where: { id: { in: created } } });
    await app.close();
  });

  it('shows a verified organization and its events, newest first, without private fields', async () => {
    const response = await request(app.getHttpServer()).get(`${URL}/${verified.id}`).expect(200);
    const body = response.body as PublicOrganization;

    expect(Object.keys(body).sort()).toEqual([
      'contact',
      'createdAt',
      'events',
      'id',
      'name',
      'type',
    ]);
    expect(body).toEqual({
      id: verified.id,
      name: `E2E Public Center ${run}`,
      type: 'organizer',
      contact: `info-${run}@center.test`,
      createdAt: expect.any(String),
      events: [
        { title: 'Newer Olympiad', subject: 'chemistry', date: '2026-04-20', level: 'national' },
        { title: 'Older Olympiad', subject: 'physics', date: '2025-03-01', level: 'school' },
      ],
    });
    for (const event of body.events) {
      expect(Object.keys(event).sort()).toEqual(['date', 'level', 'subject', 'title']);
    }
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(verified.bin);
    expect(raw).not.toContain(staffLogin);
    expect(raw).not.toContain('verified');
  });

  it('answers 404 for a pending organization, the same as for an unknown one', async () => {
    const hidden = await request(app.getHttpServer()).get(`${URL}/${pending.id}`).expect(404);
    const unknown = await request(app.getHttpServer()).get(`${URL}/${randomUUID()}`).expect(404);
    expect(hidden.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Organization not found' },
    });
    expect(unknown.body).toEqual(hidden.body);
  });

  it('answers 422 for an id that is not a UUID', async () => {
    const response = await request(app.getHttpServer()).get(`${URL}/not-a-uuid`).expect(422);
    expect((response.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });

  it('lists verified organizations by name with id, name and type only', async () => {
    const response = await request(app.getHttpServer()).get(URL).expect(200);
    const body = response.body as PublicOrganizationsResponse;

    const ids = body.organizations.map((organization) => organization.id);
    expect(ids).toContain(verified.id);
    expect(ids).not.toContain(pending.id);
    const mine = body.organizations.find((organization) => organization.id === verified.id);
    expect(mine).toEqual({ id: verified.id, name: `E2E Public Center ${run}`, type: 'organizer' });
    for (const organization of body.organizations) {
      expect(Object.keys(organization).sort()).toEqual(['id', 'name', 'type']);
    }
  });
});
