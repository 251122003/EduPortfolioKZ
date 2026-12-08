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
  OrganizationEvent,
  OrganizationEventsResponse,
} from '../src/organization-awards/organization-awards.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { InMemorySmsSender } from './support/in-memory-sms-sender.js';

// End-to-end test of PATCH /api/awards/:id (BE-25, UC-4 A1, FR-5, FR-21) against the real local
// database from backend/.env. Every run creates its own SYNTHETIC organizations, IINs and phones
// (valid check digit, belong to nobody), because awards and the audit log cannot be deleted.
const PASSWORD = 'Correct-Horse-1';
const FULL_NAME = 'Түзетова Мадина';
// The synthetic IIN space is small (about 9 000 numbers) and shared with other e2e files, and the
// local database keeps the students of earlier runs. A random IIN that already belongs to another
// record gives 409 PARTICIPANT_DATA_MISMATCH, so a participant gets an IIN that is still free.
const MAX_IIN_ATTEMPTS = 100;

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

function errorCodeOf(response: request.Response): string {
  return (response.body as { error: { code: string } }).error.code;
}

interface Participant {
  iin: string;
  phone: string;
}

describe('Organization edits its own award (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let crypto: IdentityCrypto;
  let passwordHash: string;
  const sms = new InMemorySmsSender();
  const run = randomUUID().slice(0, 8);
  // Every IIN and phone used in this run, checked against responses and server output.
  const participants: Participant[] = [];
  // Everything the server prints during the run.
  const printed: string[] = [];
  const capture = (chunk: unknown): boolean => {
    printed.push(String(chunk));
    return true;
  };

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
    vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    vi.spyOn(process.stderr, 'write').mockImplementation(capture);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app.close();
    const output = printed.join('');
    expect(output).not.toContain(PASSWORD);
    for (const { iin, phone } of participants) {
      expect(output).not.toContain(iin);
      expect(output).not.toContain(phone.slice(1));
    }
  });

  /** Fails when a response body contains the password, an IIN or a phone of this run. */
  function expectNoSecrets(response: request.Response): void {
    const raw = JSON.stringify(response.body);
    expect(raw).not.toContain(PASSWORD);
    for (const { iin, phone } of participants) {
      expect(raw).not.toContain(iin);
      expect(raw).not.toContain(phone.slice(1));
    }
  }

  async function staffSession(
    role: 'organization' | 'admin',
    status: OrgStatus = 'verified',
  ): Promise<{ cookie: string; userId: string; organizationId: string | null }> {
    const suffix = randomUUID().slice(0, 8);
    const organization =
      role === 'organization'
        ? await prisma.organization.create({
            data: {
              name: `E2E Edit Org ${suffix}`,
              bin: syntheticBin(),
              type: 'education_center',
              status,
              contact: 'e2e@olympiad.test',
            },
          })
        : null;
    const login = `e2e-edit-${role}-${suffix}@eduportfolio.test`;
    const user = await prisma.user.create({
      data: { role, login, passwordHash, organizationId: organization?.id ?? null },
    });
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login, password: PASSWORD })
      .expect(200);
    return {
      cookie: cookieFrom(response),
      userId: user.id,
      organizationId: organization?.id ?? null,
    };
  }

  async function createEvent(
    cookie: string,
    title = `Edit Olympiad ${run}`,
  ): Promise<OrganizationEvent> {
    const response = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', cookie)
      .send({ title, date: '2026-10-15', level: 'regional', subject: 'mathematics' })
      .expect(201);
    return response.body as OrganizationEvent;
  }

  async function createAward(
    cookie: string,
    eventId: string,
    given?: Participant,
  ): Promise<OrganizationAward> {
    const participant = given ?? (await newParticipant());
    const response = await request(app.getHttpServer())
      .post(`/api/events/${eventId}/awards`)
      .set('Cookie', cookie)
      .send({
        iin: participant.iin,
        fullName: FULL_NAME,
        phone: participant.phone,
        type: 'diploma',
        place: 1,
        documentNumber: `EDIT-${run}-${randomUUID().slice(0, 8)}`,
      })
      // On an unexpected answer: only the HTTP status and error.code, never the request data.
      .expect((res) => {
        if (res.status !== 201) {
          const body = res.body as { error?: { code?: unknown } };
          throw new Error(`createAward: HTTP ${res.status}, error.code ${String(body.error?.code)}`);
        }
      })
      .expect(201);
    return response.body as OrganizationAward;
  }

  /** A participant whose IIN no student has yet, neither from this run nor from earlier ones. */
  async function newParticipant(): Promise<Participant> {
    for (let attempt = 0; attempt < MAX_IIN_ATTEMPTS; attempt += 1) {
      const iin = syntheticIin();
      if (participants.some((known) => known.iin === iin)) continue;
      const taken = await prisma.student.findUnique({
        where: { iinHash: crypto.hash('iin', iin) },
        select: { id: true },
      });
      if (taken === null) {
        const participant = { iin, phone: syntheticPhone() };
        participants.push(participant);
        return participant;
      }
    }
    throw new Error(`No free synthetic IIN after ${MAX_IIN_ATTEMPTS} attempts`);
  }

  function patch(cookie: string | null, id: string, body: object): request.Test {
    const req = request(app.getHttpServer()).patch(`/api/awards/${id}`);
    return (cookie === null ? req : req.set('Cookie', cookie)).send(body);
  }

  function updateEntries(awardId: string) {
    return prisma.auditLog.findMany({
      where: { entity: 'award', entityId: awardId, action: 'update' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  it('edits place, document number and event title, sets corrected and logs each change', async () => {
    const org = await staffSession('organization');
    const event = await createEvent(org.cookie);
    const award = await createAward(org.cookie, event.id);
    const neighbour = await createAward(org.cookie, event.id);

    // Place: active -> corrected.
    const placed = await patch(org.cookie, award.id, { place: 2 }).expect(200);
    expectNoSecrets(placed);
    expect(placed.body).toEqual({ ...award, place: 2, status: 'corrected' });

    // Document number of an already corrected award.
    const newNumber = `EDIT-${run}-NEW-${randomUUID().slice(0, 4)}`;
    const numbered = await patch(org.cookie, award.id, { documentNumber: ` ${newNumber} ` }).expect(
      200,
    );
    expectNoSecrets(numbered);
    expect(numbered.body).toEqual({
      ...award,
      place: 2,
      documentNumber: newNumber,
      status: 'corrected',
    });

    // Event title: the award moves to a new event; the neighbour keeps the old one.
    const renamed = await patch(org.cookie, award.id, { eventTitle: `Renamed ${run}` }).expect(200);
    expectNoSecrets(renamed);
    const edited = renamed.body as OrganizationAward;
    expect(edited.event).toEqual({
      id: expect.any(String),
      title: `Renamed ${run}`,
      date: '2026-10-15',
    });
    expect(edited.event.id).not.toBe(event.id);
    expect(edited.status).toBe('corrected');

    const events = await request(app.getHttpServer())
      .get('/api/events')
      .set('Cookie', org.cookie)
      .expect(200);
    expect((events.body as OrganizationEventsResponse).events).toEqual(
      expect.arrayContaining([
        event,
        {
          id: edited.event.id,
          title: `Renamed ${run}`,
          date: '2026-10-15',
          level: 'regional',
          subject: 'mathematics',
          description: null,
          registrationUrl: null,
          registrationDeadline: null,
          showInAnnouncements: false,
        },
      ]),
    );
    const untouched = await prisma.award.findUniqueOrThrow({ where: { id: neighbour.id } });
    expect(untouched.status).toBe('active');
    expect(untouched.eventId).toBe(event.id);

    // One audit entry per edit, with only the changed fields and no personal data.
    const entries = await updateEntries(award.id);
    expect(entries.map(({ actorId, before, after }) => ({ actorId, before, after }))).toEqual([
      {
        actorId: org.userId,
        before: { place: 1, status: 'active' },
        after: { place: 2, status: 'corrected' },
      },
      {
        actorId: org.userId,
        before: { documentNumber: award.documentNumber },
        after: { documentNumber: newNumber },
      },
      {
        actorId: org.userId,
        before: { eventId: event.id, eventTitle: event.title },
        after: { eventId: edited.event.id, eventTitle: `Renamed ${run}` },
      },
    ]);
    const eventAudit = await prisma.auditLog.findMany({
      where: { entity: 'event', entityId: edited.event.id },
    });
    expect(eventAudit.map((entry) => entry.action)).toEqual(['create']);
    const allAudit = JSON.stringify(
      await prisma.auditLog.findMany({ where: { actorId: org.userId } }),
    );
    for (const { iin, phone } of participants) {
      expect(allAudit).not.toContain(iin);
      expect(allAudit).not.toContain(phone);
    }
    expect(allAudit).not.toContain('Мадина');

    // FR-21: one review job at creation and one per edit; the neighbour has only its own.
    expect(await prisma.aiJob.count({ where: { awardId: award.id } })).toBe(4);
    expect(await prisma.aiJob.count({ where: { awardId: neighbour.id } })).toBe(1);

    // FR-19: the award is still there.
    expect(await prisma.award.count({ where: { id: award.id } })).toBe(1);
  });

  it('a new event title copies an announced event without its announcement (BE-32)', async () => {
    const org = await staffSession('organization');
    const created = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', org.cookie)
      .send({
        title: `Announced edit ${run}`,
        date: '2026-10-15',
        level: 'regional',
        subject: 'mathematics',
        description: 'City round',
        registrationUrl: 'https://olymp.kz/register',
        registrationDeadline: '2026-10-01',
        showInAnnouncements: true,
      })
      .expect(201);
    const original = created.body as OrganizationEvent;
    const award = await createAward(org.cookie, original.id);

    const renamed = await patch(org.cookie, award.id, {
      eventTitle: `Announced copy ${run}`,
    }).expect(200);
    const copyId = (renamed.body as OrganizationAward).event.id;
    expect(copyId).not.toBe(original.id);

    const listed = await request(app.getHttpServer())
      .get('/api/events')
      .set('Cookie', org.cookie)
      .expect(200);
    const events = (listed.body as OrganizationEventsResponse).events;
    expect(events.find((item) => item.id === original.id)).toStrictEqual(original);
    expect(events.find((item) => item.id === copyId)).toStrictEqual({
      id: copyId,
      title: `Announced copy ${run}`,
      date: '2026-10-15',
      level: 'regional',
      subject: 'mathematics',
      description: null,
      registrationUrl: null,
      registrationDeadline: null,
      showInAnnouncements: false,
    });

    const copyAudit = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'event', entityId: copyId, action: 'create' },
    });
    expect(copyAudit.after).toMatchObject({
      hasDescription: false,
      hasRegistrationUrl: false,
      registrationDeadline: null,
      showInAnnouncements: false,
    });
  });

  it('answers 200 without audit entry or AI job when nothing changes', async () => {
    const org = await staffSession('organization');
    const event = await createEvent(org.cookie);
    const award = await createAward(org.cookie, event.id);

    const same = await patch(org.cookie, award.id, {
      place: 1,
      documentNumber: award.documentNumber,
      eventTitle: event.title,
    }).expect(200);
    expect(same.body).toEqual(award);
    expect(await updateEntries(award.id)).toHaveLength(0);
    expect(await prisma.aiJob.count({ where: { awardId: award.id } })).toBe(1);
  });

  it('shows the edited award to the student in GET /me/awards', async () => {
    const org = await staffSession('organization');
    const event = await createEvent(org.cookie);
    const participant = await newParticipant();
    const titled = await createAward(org.cookie, event.id, participant);
    const numbered = await createAward(org.cookie, event.id, participant);

    const started = await request(app.getHttpServer())
      .post('/api/auth/register/student')
      .send({ ...participant, fullName: FULL_NAME, password: PASSWORD, consent: true })
      .expect(202);
    const otpId = (started.body as { otpId: string }).otpId;
    const verified = await request(app.getHttpServer())
      .post('/api/auth/verify-otp')
      .send({ otpId, code: sms.codeFor(otpId) })
      .expect(201);
    const studentCookie = cookieFrom(verified);

    await patch(org.cookie, titled.id, { eventTitle: `Student view ${run}` }).expect(200);
    const newNumber = `EDIT-${run}-ST-${randomUUID().slice(0, 4)}`;
    await patch(org.cookie, numbered.id, { documentNumber: newNumber, place: 3 }).expect(200);

    const mine = await request(app.getHttpServer())
      .get('/api/me/awards')
      .set('Cookie', studentCookie)
      .expect(200);
    expectNoSecrets(mine);
    const awards = (mine.body as StudentAwardsResponse).awards;
    expect(awards).toHaveLength(2);
    expect(awards.find((a) => a.id === titled.id)).toEqual(
      expect.objectContaining({
        status: 'corrected',
        documentNumber: titled.documentNumber,
        place: 1,
        event: expect.objectContaining({ title: `Student view ${run}` }) as unknown,
      }),
    );
    expect(awards.find((a) => a.id === numbered.id)).toEqual(
      expect.objectContaining({
        status: 'corrected',
        documentNumber: newNumber,
        place: 3,
        event: expect.objectContaining({ title: event.title }) as unknown,
      }),
    );

    // A student cannot edit awards.
    const forbidden = await patch(studentCookie, titled.id, { place: 2 }).expect(403);
    expect(errorCodeOf(forbidden)).toBe('FORBIDDEN');
  });

  it('refuses another organization, a revoked award, a taken number and invalid input', async () => {
    const org = await staffSession('organization');
    const other = await staffSession('organization');
    const event = await createEvent(org.cookie);
    const award = await createAward(org.cookie, event.id);
    const second = await createAward(org.cookie, event.id);

    // UC-4 A2: another organization's award.
    const foreign = await patch(other.cookie, award.id, { place: 2 }).expect(403);
    expect(foreign.body).toEqual({ error: { code: 'FORBIDDEN', message: 'Access denied' } });

    // UC-2 A2 rule: the number of another award of the same organization.
    const duplicate = await patch(org.cookie, award.id, {
      documentNumber: second.documentNumber,
    }).expect(409);
    expect(errorCodeOf(duplicate)).toBe('AWARD_EXISTS');

    // Validation: 422 before any database work.
    for (const body of [
      {},
      { place: 0 },
      { documentNumber: '' },
      { eventTitle: 'x'.repeat(256) },
      { place: 2, iin: syntheticIin() },
      { place: 2, phone: syntheticPhone() },
      { place: 2, fullName: 'Басқа Адам' },
      { place: 2, type: 'certificate' },
    ]) {
      const invalid = await patch(org.cookie, award.id, body).expect(422);
      expect(errorCodeOf(invalid)).toBe('VALIDATION_ERROR');
    }
    const badId = await patch(org.cookie, 'not-a-uuid', { place: 2 }).expect(422);
    expect(errorCodeOf(badId)).toBe('VALIDATION_ERROR');

    const unknown = await patch(org.cookie, randomUUID(), { place: 2 }).expect(404);
    expect(errorCodeOf(unknown)).toBe('NOT_FOUND');

    // UC-4 A4: a revoked award (set directly, the revoke flow is not built yet).
    await prisma.award.update({ where: { id: award.id }, data: { status: 'revoked' } });
    const revoked = await patch(org.cookie, award.id, { place: 2 }).expect(409);
    expect(errorCodeOf(revoked)).toBe('AWARD_REVOKED');

    // Nothing above changed the award or wrote an update entry.
    const stored = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });
    expect(stored.place).toBe(1);
    expect(stored.documentNumber).toBe(award.documentNumber);
    expect(await updateEntries(award.id)).toHaveLength(0);
    expect(await prisma.aiJob.count({ where: { awardId: award.id } })).toBe(1);
  });

  it('answers 403 ORGANIZATION_NOT_VERIFIED when the organization is no longer verified', async () => {
    const org = await staffSession('organization');
    const event = await createEvent(org.cookie);
    const award = await createAward(org.cookie, event.id);
    await prisma.organization.update({
      where: { id: org.organizationId ?? '' },
      data: { status: 'suspended' },
    });

    const response = await patch(org.cookie, award.id, { place: 2 }).expect(403);
    expect(response.body).toEqual({
      error: { code: 'ORGANIZATION_NOT_VERIFIED', message: 'Organization is not verified' },
    });
  });

  it('answers 403 to an admin and 401 without a session', async () => {
    const org = await staffSession('organization');
    const event = await createEvent(org.cookie);
    const award = await createAward(org.cookie, event.id);
    const admin = await staffSession('admin');

    const asAdmin = await patch(admin.cookie, award.id, { place: 2 }).expect(403);
    expect(errorCodeOf(asAdmin)).toBe('FORBIDDEN');
    const guest = await patch(null, award.id, { place: 2 }).expect(401);
    expect(errorCodeOf(guest)).toBe('UNAUTHORIZED');
  });

  it('gives one 200 and one 409 to two parallel edits to the same new document number', async () => {
    const org = await staffSession('organization');
    const event = await createEvent(org.cookie);
    const first = await createAward(org.cookie, event.id);
    const second = await createAward(org.cookie, event.id);
    const newNumber = `EDIT-${run}-RACE-${randomUUID().slice(0, 4)}`;

    const responses = await Promise.all([
      patch(org.cookie, first.id, { documentNumber: newNumber }),
      patch(org.cookie, second.id, { documentNumber: newNumber }),
    ]);
    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    const loser = responses.find((r) => r.status === 409);
    expect(loser === undefined ? null : errorCodeOf(loser)).toBe('AWARD_EXISTS');

    const entries = await prisma.auditLog.findMany({
      where: { entity: 'award', action: 'update', entityId: { in: [first.id, second.id] } },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].after).toEqual(
      expect.objectContaining({ documentNumber: newNumber }) as unknown,
    );
    expect(
      await prisma.award.count({
        where: { organizationId: org.organizationId ?? '', documentNumber: newNumber },
      }),
    ).toBe(1);
  });
});
