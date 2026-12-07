import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SMS_SENDER } from '../src/auth/sms/sms-sender.js';
import type { StudentAwardsResponse } from '../src/awards/awards.types.js';
import type {
  AdminChangeRequest,
  AdminChangeRequestsResponse,
  OrganizationChangeRequest,
  OrganizationChangeRequestsResponse,
} from '../src/change-requests/change-requests.types.js';
import { IdentityCrypto } from '../src/common/identity/identity-crypto.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import type {
  OrganizationAward,
  OrganizationEvent,
} from '../src/organization-awards/organization-awards.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { InMemorySmsSender } from './support/in-memory-sms-sender.js';

// End-to-end test of change requests (BE-26, UC-4, FR-6, §9.5) against the real local database from
// backend/.env. Every run creates its own SYNTHETIC organizations, IINs and phones (valid check
// digit, belong to nobody), because awards, change requests and the audit log are never deleted.
const PASSWORD = 'Correct-Horse-1';
const FULL_NAME = 'Өзгертов Ерлан';

/** A random synthetic IIN of an adult born on 2 February 2006 (2000s century digit). */
function syntheticIin(): string {
  for (;;) {
    const first11 = `0602025${randomInt(0, 10_000).toString().padStart(4, '0')}`;
    const check = iinCheckDigit(first11);
    if (check !== null) {
      return `${first11}${check}`;
    }
  }
}

function syntheticPhone(): string {
  return `+7708${randomInt(0, 10_000_000).toString().padStart(7, '0')}`;
}

function syntheticBin(): string {
  return `8${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`;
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

interface Staff {
  cookie: string;
  userId: string;
}

describe('Change requests (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let crypto: IdentityCrypto;
  let passwordHash: string;
  const sms = new InMemorySmsSender();
  const run = randomUUID().slice(0, 8);
  // Every IIN and phone used in this run, checked against responses, audit and server output.
  const participants: Participant[] = [];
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

  /** Fails when a body contains the password, an IIN, a phone or the participant name of this run. */
  function expectNoSecrets(body: unknown): void {
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(PASSWORD);
    expect(raw).not.toContain(FULL_NAME);
    for (const { iin, phone } of participants) {
      expect(raw).not.toContain(iin);
      expect(raw).not.toContain(phone.slice(1));
    }
  }

  function newParticipant(): Participant {
    const participant = { iin: syntheticIin(), phone: syntheticPhone() };
    participants.push(participant);
    return participant;
  }

  async function staffSession(role: 'organization' | 'admin'): Promise<Staff> {
    const suffix = randomUUID().slice(0, 8);
    const organization =
      role === 'organization'
        ? await prisma.organization.create({
            data: {
              name: `E2E CR Org ${suffix}`,
              bin: syntheticBin(),
              type: 'school',
              status: 'verified',
              contact: 'e2e@olympiad.test',
            },
          })
        : null;
    const login = `e2e-cr-${role}-${suffix}@eduportfolio.test`;
    const user = await prisma.user.create({
      data: { role, login, passwordHash, organizationId: organization?.id ?? null },
    });
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ login, password: PASSWORD })
      .expect(200);
    return { cookie: cookieFrom(response), userId: user.id };
  }

  async function createAward(
    org: Staff,
    participant: Participant = newParticipant(),
  ): Promise<OrganizationAward> {
    const event = await request(app.getHttpServer())
      .post('/api/events')
      .set('Cookie', org.cookie)
      .send({ title: `CR Olympiad ${run}`, date: '2026-10-15', level: 'regional', subject: 'math' })
      .expect(201);
    const response = await request(app.getHttpServer())
      .post(`/api/events/${(event.body as OrganizationEvent).id}/awards`)
      .set('Cookie', org.cookie)
      .send({
        iin: participant.iin,
        fullName: FULL_NAME,
        phone: participant.phone,
        type: 'diploma',
        place: 1,
        documentNumber: `CR-${run}-${randomUUID().slice(0, 8)}`,
      })
      .expect(201);
    return response.body as OrganizationAward;
  }

  function submit(cookie: string | null, body: object): request.Test {
    const req = request(app.getHttpServer()).post('/api/change-requests');
    return (cookie === null ? req : req.set('Cookie', cookie)).send(body);
  }

  function review(cookie: string | null, id: string, body: object): request.Test {
    const req = request(app.getHttpServer()).patch(`/api/admin/change-requests/${id}`);
    return (cookie === null ? req : req.set('Cookie', cookie)).send(body);
  }

  function changeIin(awardId: string, participant: Participant, reason = 'Typo in IIN'): object {
    return {
      awardId,
      type: 'change_iin',
      reason,
      payload: { iin: participant.iin, fullName: FULL_NAME, phone: participant.phone },
    };
  }

  /** Every audit entry of this test's entities, as raw JSON, has no personal data. */
  async function expectCleanAudit(entityIds: string[]): Promise<void> {
    const rows = await prisma.auditLog.findMany({ where: { entityId: { in: entityIds } } });
    expect(rows.length).toBeGreaterThan(0);
    expectNoSecrets(rows);
  }

  it('checks session and role on every route', async () => {
    const org = await staffSession('organization');
    const admin = await staffSession('admin');
    const id = randomUUID();

    expect(errorCodeOf(await submit(null, {}).expect(401))).toBe('UNAUTHORIZED');
    await request(app.getHttpServer()).get('/api/change-requests').expect(401);
    await request(app.getHttpServer()).get('/api/admin/change-requests').expect(401);
    await review(null, id, { decision: 'approve' }).expect(401);

    expect(
      errorCodeOf(
        await submit(admin.cookie, { awardId: id, type: 'revoke', reason: 'x' }).expect(403),
      ),
    ).toBe('FORBIDDEN');
    await request(app.getHttpServer())
      .get('/api/admin/change-requests')
      .set('Cookie', org.cookie)
      .expect(403);
    await review(org.cookie, id, { decision: 'approve' }).expect(403);
  });

  it('revokes an award after Admin approval (UC-4 main flow, A4)', async () => {
    const org = await staffSession('organization');
    const admin = await staffSession('admin');
    const owner = newParticipant();
    const award = await createAward(org, owner);

    // The student claims the record, to see the revoke reason later (FR-12).
    const studentUser = await prisma.user.create({ data: { role: 'student', passwordHash } });
    await prisma.student.update({
      where: { iinHash: crypto.hash('iin', owner.iin) },
      data: { userId: studentUser.id, status: 'claimed' },
    });

    const created = await submit(org.cookie, {
      awardId: award.id,
      type: 'revoke',
      reason: ` Forged diploma ${run} `,
    }).expect(201);
    expectNoSecrets(created.body);
    const pending = created.body as OrganizationChangeRequest;
    expect(pending).toEqual({
      id: expect.any(String),
      type: 'revoke',
      status: 'pending',
      reason: `Forged diploma ${run}`,
      reviewComment: null,
      createdAt: expect.any(String),
      reviewedAt: null,
      award: {
        id: award.id,
        documentNumber: award.documentNumber,
        status: 'active',
        event: { title: award.event.title, date: '2026-10-15' },
      },
    });

    // A second request for the same award while the first is pending.
    const again = await submit(org.cookie, { awardId: award.id, type: 'revoke', reason: 'x' });
    expect(again.status).toBe(409);
    expect(errorCodeOf(again)).toBe('CHANGE_REQUEST_PENDING');

    const own = await request(app.getHttpServer())
      .get('/api/change-requests')
      .set('Cookie', org.cookie)
      .expect(200);
    expect((own.body as OrganizationChangeRequestsResponse).changeRequests).toEqual([pending]);

    const all = await request(app.getHttpServer())
      .get('/api/admin/change-requests')
      .set('Cookie', admin.cookie)
      .expect(200);
    expectNoSecrets(all.body);
    const list = (all.body as AdminChangeRequestsResponse).changeRequests;
    const listed = list.find((item) => item.id === pending.id);
    expect(listed).toMatchObject({
      type: 'revoke',
      status: 'pending',
      award: { documentNumber: award.documentNumber, status: 'active' },
    });
    expect(listed?.award).not.toHaveProperty('id');
    // Pending first.
    const firstDone = list.findIndex((item) => item.status !== 'pending');
    const lastPending = list.map((item) => item.status).lastIndexOf('pending');
    expect(firstDone === -1 || lastPending < firstDone).toBe(true);

    // A3: a rejection needs a comment.
    const noComment = await review(admin.cookie, pending.id, { decision: 'reject' });
    expect(noComment.status).toBe(422);
    expect(errorCodeOf(noComment)).toBe('VALIDATION_ERROR');

    const approved = await review(admin.cookie, pending.id, { decision: 'approve' }).expect(200);
    expectNoSecrets(approved.body);
    const decided = approved.body as AdminChangeRequest;
    expect(decided.status).toBe('approved');
    expect(decided.reviewedAt).not.toBeNull();
    expect(decided.award.status).toBe('revoked');

    const row = await prisma.changeRequest.findUniqueOrThrow({ where: { id: pending.id } });
    expect(row.reviewedBy).toBe(admin.userId);
    expect(row.reviewedAt).not.toBeNull();
    // FR-19: the award stays, only its status changes.
    const stored = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });
    expect(stored.status).toBe('revoked');

    const awardAudit = await prisma.auditLog.findMany({
      where: { entity: 'award', entityId: award.id, action: 'status_change' },
    });
    expect(awardAudit.map(({ actorId, before, after }) => ({ actorId, before, after }))).toEqual([
      {
        actorId: admin.userId,
        before: { status: 'active' },
        after: { status: 'revoked', changeRequestId: pending.id },
      },
    ]);
    const requestAudit = await prisma.auditLog.findMany({
      where: { entity: 'change_request', entityId: pending.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(requestAudit.map(({ actorId, action }) => ({ actorId, action }))).toEqual([
      { actorId: org.userId, action: 'create' },
      { actorId: admin.userId, action: 'status_change' },
    ]);

    // Only a pending request can be decided.
    const twice = await review(admin.cookie, pending.id, { decision: 'reject', comment: 'late' });
    expect(twice.status).toBe(409);
    expect(errorCodeOf(twice)).toBe('CHANGE_REQUEST_STATUS_CONFLICT');

    // A4: a revoked award takes no new requests.
    const afterRevoke = await submit(org.cookie, {
      awardId: award.id,
      type: 'revoke',
      reason: 'x',
    });
    expect(afterRevoke.status).toBe(409);
    expect(errorCodeOf(afterRevoke)).toBe('AWARD_REVOKED');

    // The student sees the award as revoked, with the reason of the approved request.
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ phone: owner.phone, password: PASSWORD })
      .expect(200);
    const mine = await request(app.getHttpServer())
      .get('/api/me/awards')
      .set('Cookie', cookieFrom(login))
      .expect(200);
    const shown = (mine.body as StudentAwardsResponse).awards.find((item) => item.id === award.id);
    expect(shown).toMatchObject({ status: 'revoked', revokeReason: `Forged diploma ${run}` });

    await expectCleanAudit([award.id, pending.id]);
  });

  it('answers 403 for another organization’s award, 404 for an unknown one, 422 for merge', async () => {
    const owner = await staffSession('organization');
    const stranger = await staffSession('organization');
    const award = await createAward(owner);

    const foreign = await submit(stranger.cookie, {
      awardId: award.id,
      type: 'revoke',
      reason: 'x',
    });
    expect(foreign.status).toBe(403);
    expect(errorCodeOf(foreign)).toBe('FORBIDDEN');

    const unknown = await submit(owner.cookie, {
      awardId: randomUUID(),
      type: 'revoke',
      reason: 'x',
    });
    expect(unknown.status).toBe(404);
    expect(errorCodeOf(unknown)).toBe('NOT_FOUND');

    const merge = await submit(owner.cookie, {
      awardId: award.id,
      type: 'merge_duplicates',
      reason: 'x',
    });
    expect(merge.status).toBe(422);
    expect(errorCodeOf(merge)).toBe('VALIDATION_ERROR');

    const noReason = await submit(owner.cookie, { awardId: award.id, type: 'revoke', reason: ' ' });
    expect(noReason.status).toBe(422);

    expect(await prisma.changeRequest.count({ where: { awardId: award.id } })).toBe(0);
  });

  it('moves the award to a new IIN after approval, keeping the IIN only encrypted', async () => {
    const org = await staffSession('organization');
    const admin = await staffSession('admin');
    const wrong = newParticipant();
    const award = await createAward(org, wrong);
    const oldStudent = await prisma.student.findUniqueOrThrow({
      where: { iinHash: crypto.hash('iin', wrong.iin) },
    });
    const right = newParticipant();

    const created = await submit(org.cookie, changeIin(award.id, right)).expect(201);
    expectNoSecrets(created.body);
    const pending = created.body as OrganizationChangeRequest;
    expect(pending).toMatchObject({ type: 'change_iin', status: 'pending' });
    expect(pending).not.toHaveProperty('payload');

    // Stored only encrypted; the JSON payload column is not used.
    const stored = await prisma.changeRequest.findUniqueOrThrow({ where: { id: pending.id } });
    expect(stored.payload).toBeNull();
    expect(stored.payloadEncrypted).not.toBeNull();
    const bytes = Buffer.from(stored.payloadEncrypted ?? new Uint8Array()).toString('latin1');
    expect(bytes).not.toContain(right.iin);
    expect(bytes).not.toContain(right.phone.slice(1));

    // The admin sees only the fact of the change, never the new IIN.
    const all = await request(app.getHttpServer())
      .get('/api/admin/change-requests')
      .set('Cookie', admin.cookie)
      .expect(200);
    expectNoSecrets(all.body);

    const approved = await review(admin.cookie, pending.id, {
      decision: 'approve',
      comment: 'Checked the document',
    }).expect(200);
    expectNoSecrets(approved.body);
    expect(approved.body).toMatchObject({
      type: 'change_iin',
      status: 'approved',
      reviewComment: 'Checked the document',
      award: { status: 'corrected' },
    });

    const newStudent = await prisma.student.findUniqueOrThrow({
      where: { iinHash: crypto.hash('iin', right.iin) },
    });
    expect(newStudent.status).toBe('unclaimed');
    expect(crypto.decrypt(newStudent.iinEncrypted)).toBe(right.iin);
    const moved = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });
    expect(moved.studentId).toBe(newStudent.id);
    expect(moved.status).toBe('corrected');
    // The old record stays, now without this award.
    expect(await prisma.student.count({ where: { id: oldStudent.id } })).toBe(1);

    const cleared = await prisma.changeRequest.findUniqueOrThrow({ where: { id: pending.id } });
    expect(cleared.payloadEncrypted).toBeNull();

    const update = await prisma.auditLog.findMany({
      where: { entity: 'award', entityId: award.id, action: 'update' },
    });
    expect(update.map(({ actorId, before, after }) => ({ actorId, before, after }))).toEqual([
      {
        actorId: admin.userId,
        before: { studentId: oldStudent.id, status: 'active' },
        after: { studentId: newStudent.id, status: 'corrected', changeRequestId: pending.id },
      },
    ]);
    const studentAudit = await prisma.auditLog.findMany({
      where: { entity: 'student', entityId: newStudent.id },
    });
    expect(studentAudit.map(({ actorId, action }) => ({ actorId, action }))).toEqual([
      { actorId: admin.userId, action: 'create' },
    ]);

    await expectCleanAudit([award.id, pending.id, newStudent.id]);
  });

  it('moves the award to an existing student with the same name and phone', async () => {
    const org = await staffSession('organization');
    const admin = await staffSession('admin');
    const known = newParticipant();
    await createAward(org, known);
    const award = await createAward(org);

    const created = await submit(org.cookie, changeIin(award.id, known)).expect(201);
    await review(admin.cookie, (created.body as OrganizationChangeRequest).id, {
      decision: 'approve',
    }).expect(200);

    const knownStudent = await prisma.student.findUniqueOrThrow({
      where: { iinHash: crypto.hash('iin', known.iin) },
    });
    const moved = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });
    expect(moved.studentId).toBe(knownStudent.id);
    expect(moved.status).toBe('corrected');
  });

  it('refuses the same IIN and a known IIN with other participant data', async () => {
    const org = await staffSession('organization');
    const owner = newParticipant();
    const award = await createAward(org, owner);

    const same = await submit(org.cookie, changeIin(award.id, owner));
    expect(same.status).toBe(409);
    expect(errorCodeOf(same)).toBe('SAME_IIN');

    const known = newParticipant();
    await createAward(org, known);
    const mismatch = await submit(
      org.cookie,
      changeIin(award.id, { ...known, phone: syntheticPhone() }),
    );
    expect(mismatch.status).toBe(409);
    expect(errorCodeOf(mismatch)).toBe('PARTICIPANT_DATA_MISMATCH');
    expectNoSecrets(mismatch.body);

    expect(await prisma.changeRequest.count({ where: { awardId: award.id } })).toBe(0);
  });

  it('rejects with a comment, leaves the award unchanged and allows a new request', async () => {
    const org = await staffSession('organization');
    const admin = await staffSession('admin');
    const award = await createAward(org);

    const created = await submit(org.cookie, changeIin(award.id, newParticipant())).expect(201);
    const id = (created.body as OrganizationChangeRequest).id;
    const before = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });

    const rejected = await review(admin.cookie, id, {
      decision: 'reject',
      comment: ' No supporting document ',
    }).expect(200);
    expect(rejected.body).toMatchObject({
      status: 'rejected',
      reviewComment: 'No supporting document',
      award: { status: 'active' },
    });

    const after = await prisma.award.findUniqueOrThrow({ where: { id: award.id } });
    expect(after).toEqual(before);
    const row = await prisma.changeRequest.findUniqueOrThrow({ where: { id } });
    expect(row.payloadEncrypted).toBeNull();
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'change_request', entityId: id, action: 'status_change' },
    });
    expect(audit.map(({ before: b, after: a }) => ({ b, a }))).toEqual([
      {
        b: { status: 'pending' },
        a: { status: 'rejected', reviewComment: 'No supporting document' },
      },
    ]);

    await submit(org.cookie, { awardId: award.id, type: 'revoke', reason: 'again' }).expect(201);
  });

  it('accepts only one of two parallel requests for the same award', async () => {
    const org = await staffSession('organization');
    const award = await createAward(org);
    const body = { awardId: award.id, type: 'revoke', reason: 'parallel' };

    const results = await Promise.all([submit(org.cookie, body), submit(org.cookie, body)]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(
      await prisma.changeRequest.count({ where: { awardId: award.id, status: 'pending' } }),
    ).toBe(1);
  });

  it('answers 404 for an unknown request and 422 for an id that is not a UUID', async () => {
    const admin = await staffSession('admin');
    const unknown = await review(admin.cookie, randomUUID(), { decision: 'approve' });
    expect(unknown.status).toBe(404);
    expect(errorCodeOf(unknown)).toBe('NOT_FOUND');
    await review(admin.cookie, 'abc', { decision: 'approve' }).expect(422);
  });
});
