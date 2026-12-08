import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CLOCK } from '../src/auth/clock.js';
import type { OrgStatus } from '../src/generated/prisma/client.js';
import type {
  AnnouncementsResponse,
  EventAnnouncement,
} from '../src/organization-awards/organization-awards.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// BE-32: public GET /api/announcements against the real local database from backend/.env.
// The clock is fixed, so the result does not depend on when the test runs:
// 2026-03-10 20:30 UTC is 2026-03-11 01:30 in Asia/Almaty, so "today" is 11 March there while
// the UTC day is still 10 March. The database is shared and keeps old rows (events cannot be
// deleted), so the test checks only the events it created, by id.
const NOW = new Date('2026-03-10T20:30:00.000Z');
const YESTERDAY = '2026-03-10';
const TODAY = '2026-03-11';
const TOMORROW = '2026-03-12';
const DAY_AFTER = '2026-03-13';

function syntheticBin(): string {
  return `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`;
}

const announcementKeys = [
  'date',
  'description',
  'id',
  'level',
  'organization',
  'registrationDeadline',
  'registrationUrl',
  'subject',
  'title',
];

describe('Public announcements (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue(() => NOW)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createOrganization(status: OrgStatus, label: string): Promise<{ id: string; name: string }> {
    return prisma.organization.create({
      data: {
        name: `Announcer ${label} ${run}`,
        bin: syntheticBin(),
        type: 'organizer',
        status,
        contact: 'e2e@olympiad.test',
      },
      select: { id: true, name: true },
    });
  }

  async function createEvent(
    organizationId: string,
    label: string,
    date: string,
    showInAnnouncements: boolean,
  ): Promise<string> {
    const event = await prisma.event.create({
      data: {
        organizationId,
        title: `Announcement ${label} ${run}`,
        eventDate: new Date(date),
        level: 'regional',
        subject: 'mathematics',
        showInAnnouncements,
      },
      select: { id: true },
    });
    return event.id;
  }

  async function announcements(): Promise<EventAnnouncement[]> {
    // No cookie: the endpoint is public.
    const response = await request(app.getHttpServer()).get('/api/announcements').expect(200);
    return (response.body as AnnouncementsResponse).announcements;
  }

  it('lists only flagged future events of verified organizations, until the status changes', async () => {
    const first = await createOrganization('verified', 'first');
    const second = await createOrganization('verified', 'second');
    const pending = await createOrganization('pending', 'pending');

    // Included: tomorrow, flagged, verified. The deadline has passed: it does not matter.
    const full = await prisma.event.create({
      data: {
        organizationId: first.id,
        title: `Announcement full ${run}`,
        eventDate: new Date(TOMORROW),
        level: 'national',
        subject: 'physics',
        description: 'Final round for grades 9-11',
        registrationUrl: 'https://olymp.kz/register?round=final',
        registrationDeadline: new Date(YESTERDAY),
        showInAnnouncements: true,
      },
      select: { id: true },
    });
    const later = await createEvent(first.id, 'later', DAY_AFTER, true);
    const sameDayA = await createEvent(second.id, 'same-day-a', TOMORROW, true);
    const sameDayB = await createEvent(second.id, 'same-day-b', TOMORROW, true);
    // Excluded, one condition each.
    const today = await createEvent(first.id, 'today', TODAY, true);
    const notFlagged = await createEvent(first.id, 'not-flagged', TOMORROW, false);
    const notVerified = await createEvent(pending.id, 'pending-org', TOMORROW, true);

    const listed = await announcements();
    const ids = listed.map((item) => item.id);

    expect(listed.find((item) => item.id === full.id)).toStrictEqual({
      id: full.id,
      title: `Announcement full ${run}`,
      date: TOMORROW,
      level: 'national',
      subject: 'physics',
      description: 'Final round for grades 9-11',
      registrationUrl: 'https://olymp.kz/register?round=final',
      registrationDeadline: YESTERDAY,
      organization: { name: first.name },
    });
    expect(listed.find((item) => item.id === later)).toMatchObject({
      date: DAY_AFTER,
      description: null,
      registrationUrl: null,
      registrationDeadline: null,
    });
    // Only public fields, in every item (not only the ones made here).
    for (const item of listed) {
      expect(Object.keys(item).sort()).toEqual(announcementKeys);
      expect(Object.keys(item.organization)).toEqual(['name']);
    }

    // Date: an event of today in Almaty is not announced, even though the UTC day is earlier.
    expect(ids).not.toContain(today);
    // Flag.
    expect(ids).not.toContain(notFlagged);
    // Organization status.
    expect(ids).not.toContain(notVerified);

    // Nearest first; the same date keeps the creation order.
    const own = ids.filter((id) => [full.id, later, sameDayA, sameDayB].includes(id));
    expect(own).toEqual([full.id, sameDayA, sameDayB, later]);

    // The organization is suspended after publication: the next request no longer lists its events.
    await prisma.organization.update({ where: { id: first.id }, data: { status: 'suspended' } });
    const afterSuspension = (await announcements()).map((item) => item.id);
    expect(afterSuspension).not.toContain(full.id);
    expect(afterSuspension).not.toContain(later);
    expect(afterSuspension).toEqual(expect.arrayContaining([sameDayA, sameDayB]));
  });

  it('answers without a session and sets no cookie', async () => {
    const response = await request(app.getHttpServer()).get('/api/announcements').expect(200);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(Array.isArray((response.body as AnnouncementsResponse).announcements)).toBe(true);
  });
});
