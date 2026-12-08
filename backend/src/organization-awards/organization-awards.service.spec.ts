import { HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { StudentRepository } from '../auth/repositories/student.repository.js';
import { IdentityCrypto } from '../common/identity/identity-crypto.js';
import type { Student } from '../generated/prisma/client.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type { CreateAwardInput } from './organization-awards.contracts.js';
import type {
  AwardForUpdateRow,
  EventRow,
  OrganizationAwardRow,
  OrganizationAwardsRepository,
} from './organization-awards.repository.js';
import { OrganizationAwardsService } from './organization-awards.service.js';
import { ParticipantResolver } from './participant-resolver.js';

const crypto = new IdentityCrypto(randomBytes(32).toString('hex'), randomBytes(32).toString('hex'));
const db = {} as DbClient;

// Synthetic data: the IIN has a valid check digit but belongs to nobody.
const input: CreateAwardInput = {
  iin: '080315600016',
  fullName: 'Сейтқали Аружан',
  phone: '+77010000001',
  type: 'diploma',
  place: 1,
  documentNumber: 'DOC-1',
};

/** An event row as the repository returns it; without overrides, an event that is not announced. */
function eventRow(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'event-1',
    title: 'Olympiad',
    eventDate: new Date('2026-10-15'),
    level: 'regional',
    subject: 'mathematics',
    description: null,
    registrationUrl: null,
    registrationDeadline: null,
    showInAnnouncements: false,
    ...overrides,
  };
}

/** The four announcement fields of an event created without them. */
const notAnnounced = {
  description: null,
  registrationUrl: null,
  registrationDeadline: null,
  showInAnnouncements: false,
} as const;

/** The same in an event/create audit entry: only whether the text fields were filled in. */
const notAnnouncedAudit = {
  hasDescription: false,
  hasRegistrationUrl: false,
  registrationDeadline: null,
  showInAnnouncements: false,
} as const;

const awardRow: OrganizationAwardRow = {
  id: 'award-1',
  type: 'diploma',
  place: 1,
  documentNumber: 'DOC-1',
  status: 'active',
  createdAt: new Date('2026-11-30T10:00:00.000Z'),
  student: { fullName: 'Сейтқали Аружан' },
  event: {
    id: 'event-1',
    title: 'Olympiad',
    eventDate: new Date('2026-10-15'),
  },
};

function lockedAward(overrides: Partial<AwardForUpdateRow> = {}): AwardForUpdateRow {
  return {
    id: 'award-1',
    organizationId: 'org-1',
    eventId: 'event-1',
    place: 1,
    documentNumber: 'DOC-1',
    status: 'active',
    event: {
      id: 'event-1',
      title: 'Olympiad',
      eventDate: new Date('2026-10-15'),
      level: 'regional',
      subject: 'mathematics',
    },
    ...overrides,
  };
}

function existingStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: 'student-1',
    userId: null,
    iinHash: crypto.hash('iin', input.iin),
    iinEncrypted: crypto.encrypt(input.iin),
    phoneHash: crypto.hash('phone', input.phone),
    phoneEncrypted: crypto.encrypt(input.phone),
    fullName: 'СЕЙТҚАЛИ  аружан',
    status: 'unclaimed',
    guardianConsentAt: null,
    guardianRelation: null,
    guardianFullNameEncrypted: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

async function errorCode(promise: Promise<unknown>): Promise<{ status: number; code: unknown }> {
  const error = await promise.then(
    () => {
      throw new Error('Expected the call to fail');
    },
    (e: unknown) => e,
  );
  if (!(error instanceof HttpException)) {
    throw error;
  }
  const body = error.getResponse() as { code?: unknown };
  return { status: error.getStatus(), code: body.code };
}

describe('OrganizationAwardsService', () => {
  const repository = {
    findOrganizationOfUser: vi.fn(),
    createEvent: vi.fn(),
    listEvents: vi.fn(),
    findOwnEvent: vi.fn(),
    documentNumberExists: vi.fn(),
    createAward: vi.fn(),
    queueAiJob: vi.fn(),
    listAwards: vi.fn(),
    findAwardForUpdate: vi.fn(),
    updateAwardIf: vi.fn(),
    findOrganizationAward: vi.fn(),
  };
  const students = { findByIinHash: vi.fn(), createUnclaimed: vi.fn() };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn((work: (client: DbClient) => Promise<unknown>) => work(db)),
  };
  const service = new OrganizationAwardsService(
    repository as unknown as OrganizationAwardsRepository,
    new ParticipantResolver(
      students as unknown as StudentRepository,
      audit as unknown as AuditLogRepository,
      crypto,
    ),
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.findOrganizationOfUser.mockResolvedValue({
      id: 'org-1',
      status: 'verified',
    });
    repository.findOwnEvent.mockResolvedValue({ id: 'event-1' });
    repository.documentNumberExists.mockResolvedValue(false);
    repository.createAward.mockResolvedValue(awardRow);
    students.findByIinHash.mockResolvedValue(null);
    students.createUnclaimed.mockResolvedValue({ id: 'student-new' });
  });

  describe('verified organization check (FR-2)', () => {
    it.each(['pending', 'rejected', 'suspended'])(
      'answers 403 to a %s organization',
      async (status) => {
        repository.findOrganizationOfUser.mockResolvedValue({
          id: 'org-1',
          status,
        });
        await expect(errorCode(service.listEvents('user-1'))).resolves.toEqual({
          status: 403,
          code: 'ORGANIZATION_NOT_VERIFIED',
        });
        await expect(errorCode(service.createAward('user-1', 'event-1', input))).resolves.toEqual({
          status: 403,
          code: 'ORGANIZATION_NOT_VERIFIED',
        });
        expect(transactions.run).not.toHaveBeenCalled();
      },
    );

    it('answers 403 to a user without an organization', async () => {
      repository.findOrganizationOfUser.mockResolvedValue(null);
      await expect(errorCode(service.listAwards('user-1'))).resolves.toEqual({
        status: 403,
        code: 'ORGANIZATION_NOT_VERIFIED',
      });
    });
  });

  describe('createEvent', () => {
    it('creates an event from the four old fields: announcement fields are null and false', async () => {
      repository.createEvent.mockResolvedValue(eventRow());

      await expect(
        service.createEvent('user-1', {
          title: 'Olympiad',
          date: '2026-10-15',
          level: 'regional',
          subject: 'mathematics',
          showInAnnouncements: false,
        }),
      ).resolves.toStrictEqual({
        id: 'event-1',
        title: 'Olympiad',
        date: '2026-10-15',
        level: 'regional',
        subject: 'mathematics',
        ...notAnnounced,
      });
      expect(repository.createEvent).toHaveBeenCalledWith(
        {
          organizationId: 'org-1',
          title: 'Olympiad',
          eventDate: new Date('2026-10-15T00:00:00.000Z'),
          level: 'regional',
          subject: 'mathematics',
          ...notAnnounced,
        },
        db,
      );
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'user-1',
          entity: 'event',
          entityId: 'event-1',
          action: 'create',
          after: {
            title: 'Olympiad',
            date: '2026-10-15',
            level: 'regional',
            subject: 'mathematics',
            ...notAnnouncedAudit,
          },
        },
        db,
      );
    });

    it('saves the announcement fields and returns the deadline as YYYY-MM-DD', async () => {
      const announced = {
        description: 'City round',
        registrationUrl: 'https://olymp.kz/register',
        showInAnnouncements: true,
      };
      repository.createEvent.mockResolvedValue(
        eventRow({ ...announced, registrationDeadline: new Date('2026-10-01') }),
      );

      const event = await service.createEvent('user-1', {
        title: 'Olympiad',
        date: '2026-10-15',
        level: 'regional',
        subject: 'mathematics',
        ...announced,
        registrationDeadline: '2026-10-01',
      });

      expect(repository.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          ...announced,
          registrationDeadline: new Date('2026-10-01T00:00:00.000Z'),
        }),
        db,
      );
      expect(event).toStrictEqual({
        id: 'event-1',
        title: 'Olympiad',
        date: '2026-10-15',
        level: 'regional',
        subject: 'mathematics',
        ...announced,
        registrationDeadline: '2026-10-01',
      });
      // The audit entry says the text fields were filled in, without their values.
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          after: {
            title: 'Olympiad',
            date: '2026-10-15',
            level: 'regional',
            subject: 'mathematics',
            hasDescription: true,
            hasRegistrationUrl: true,
            registrationDeadline: '2026-10-01',
            showInAnnouncements: true,
          },
        }),
        db,
      );
      const audited = JSON.stringify(audit.record.mock.calls);
      expect(audited).not.toContain('City round');
      expect(audited).not.toContain('olymp.kz');
    });
  });

  it('lists the own events with dates as YYYY-MM-DD; an old event has null and false', async () => {
    repository.listEvents.mockResolvedValue([
      eventRow({ level: 'school', subject: 'physics' }),
      eventRow({
        id: 'event-2',
        description: 'City round',
        registrationUrl: 'https://olymp.kz/register',
        registrationDeadline: new Date('2026-10-01'),
        showInAnnouncements: true,
      }),
    ]);
    await expect(service.listEvents('user-1')).resolves.toStrictEqual({
      events: [
        {
          id: 'event-1',
          title: 'Olympiad',
          date: '2026-10-15',
          level: 'school',
          subject: 'physics',
          ...notAnnounced,
        },
        {
          id: 'event-2',
          title: 'Olympiad',
          date: '2026-10-15',
          level: 'regional',
          subject: 'mathematics',
          description: 'City round',
          registrationUrl: 'https://olymp.kz/register',
          registrationDeadline: '2026-10-01',
          showInAnnouncements: true,
        },
      ],
    });
    expect(repository.listEvents).toHaveBeenCalledWith('org-1');
  });

  it('lists the own awards', async () => {
    repository.listAwards.mockResolvedValue([awardRow]);
    await expect(service.listAwards('user-1')).resolves.toEqual({
      awards: [
        {
          id: 'award-1',
          type: 'diploma',
          place: 1,
          documentNumber: 'DOC-1',
          status: 'active',
          participantName: 'Сейтқали Аружан',
          event: { id: 'event-1', title: 'Olympiad', date: '2026-10-15' },
          createdAt: '2026-11-30T10:00:00.000Z',
        },
      ],
    });
    expect(repository.listAwards).toHaveBeenCalledWith('org-1');
  });

  describe('createAward', () => {
    it('creates an unclaimed student for a new IIN, the award, three audit entries and an AI job', async () => {
      const award = await service.createAward('user-1', 'event-1', input);

      expect(award.id).toBe('award-1');
      const data = students.createUnclaimed.mock.calls[0][0] as Record<string, unknown>;
      expect(data.iinHash).toBe(crypto.hash('iin', input.iin));
      expect(data.phoneHash).toBe(crypto.hash('phone', input.phone));
      expect(crypto.decrypt(data.iinEncrypted as Uint8Array)).toBe(input.iin);
      expect(crypto.decrypt(data.phoneEncrypted as Uint8Array)).toBe(input.phone);
      expect(repository.createAward).toHaveBeenCalledWith(
        {
          organizationId: 'org-1',
          eventId: 'event-1',
          studentId: 'student-new',
          type: 'diploma',
          place: 1,
          documentNumber: 'DOC-1',
          createdBy: 'user-1',
        },
        db,
      );
      const entries = audit.record.mock.calls.map(
        ([entry]) =>
          `${(entry as { entity: string }).entity}:${(entry as { action: string }).action}`,
      );
      expect(entries).toEqual(['student:create', 'award:create']);
      expect(repository.queueAiJob).toHaveBeenCalledWith('award-1', db);
    });

    it('attaches the award to the existing student when name and phone match', async () => {
      students.findByIinHash.mockResolvedValue(existingStudent());
      await service.createAward('user-1', 'event-1', input);
      expect(students.createUnclaimed).not.toHaveBeenCalled();
      expect(repository.createAward).toHaveBeenCalledWith(
        expect.objectContaining({ studentId: 'student-1' }),
        db,
      );
    });

    it.each([
      ['name', { fullName: 'Другой Человек' }],
      ['phone', { phoneHash: crypto.hash('phone', '+77019999999') }],
    ])('answers 409 PARTICIPANT_DATA_MISMATCH when the %s differs', async (_, overrides) => {
      students.findByIinHash.mockResolvedValue(existingStudent(overrides));
      await expect(errorCode(service.createAward('user-1', 'event-1', input))).resolves.toEqual({
        status: 409,
        code: 'PARTICIPANT_DATA_MISMATCH',
      });
      expect(repository.createAward).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 404 for an event of another organization', async () => {
      repository.findOwnEvent.mockResolvedValue(null);
      await expect(errorCode(service.createAward('user-1', 'event-x', input))).resolves.toEqual({
        status: 404,
        code: 'NOT_FOUND',
      });
      expect(repository.findOwnEvent).toHaveBeenCalledWith('org-1', 'event-x', db);
      expect(students.findByIinHash).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_EXISTS for a document number already used in the organization', async () => {
      repository.documentNumberExists.mockResolvedValue(true);
      await expect(errorCode(service.createAward('user-1', 'event-1', input))).resolves.toEqual({
        status: 409,
        code: 'AWARD_EXISTS',
      });
      expect(students.createUnclaimed).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_EXISTS when the unique index catches a race', async () => {
      repository.createAward.mockResolvedValue(null);
      await expect(errorCode(service.createAward('user-1', 'event-1', input))).resolves.toEqual({
        status: 409,
        code: 'AWARD_EXISTS',
      });
      expect(repository.queueAiJob).not.toHaveBeenCalled();
    });

    it('never puts IIN, phone or full name into the audit log', async () => {
      await service.createAward('user-1', 'event-1', input);
      const logged = JSON.stringify(audit.record.mock.calls);
      expect(logged).not.toContain(input.iin);
      expect(logged).not.toContain(input.phone);
      expect(logged).not.toContain('Аружан');
    });

    it('never returns IIN or phone', async () => {
      const award = await service.createAward('user-1', 'event-1', input);
      const body = JSON.stringify(award);
      expect(body).not.toContain(input.iin);
      expect(body).not.toContain(input.phone);
      expect(body).not.toContain('student-new');
    });
  });

  describe('updateAward (UC-4 A1)', () => {
    beforeEach(() => {
      repository.findAwardForUpdate.mockResolvedValue(lockedAward());
      repository.updateAwardIf.mockResolvedValue('updated');
      repository.findOrganizationAward.mockResolvedValue({ ...awardRow, status: 'corrected' });
    });

    it('answers 403 ORGANIZATION_NOT_VERIFIED before opening a transaction', async () => {
      repository.findOrganizationOfUser.mockResolvedValue({ id: 'org-1', status: 'suspended' });
      await expect(
        errorCode(service.updateAward('user-1', 'award-1', { place: 2 })),
      ).resolves.toEqual({ status: 403, code: 'ORGANIZATION_NOT_VERIFIED' });
      expect(transactions.run).not.toHaveBeenCalled();
    });

    it('changes the place, sets corrected, writes the audit entry and queues an AI job', async () => {
      const award = await service.updateAward('user-1', 'award-1', { place: 2 });

      expect(award.status).toBe('corrected');
      expect(repository.findAwardForUpdate).toHaveBeenCalledWith('award-1', db);
      expect(repository.updateAwardIf).toHaveBeenCalledWith('award-1', { place: 2 }, db);
      expect(audit.record).toHaveBeenCalledTimes(1);
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'user-1',
          entity: 'award',
          entityId: 'award-1',
          action: 'update',
          before: { place: 1, status: 'active' },
          after: { place: 2, status: 'corrected' },
        },
        db,
      );
      expect(repository.queueAiJob).toHaveBeenCalledWith('award-1', db);
    });

    it('does not repeat the status in the audit entry for a corrected award', async () => {
      repository.findAwardForUpdate.mockResolvedValue(lockedAward({ status: 'corrected' }));
      await service.updateAward('user-1', 'award-1', { place: null });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ before: { place: 1 }, after: { place: null } }),
        db,
      );
    });

    it('changes the document number after checking it is free', async () => {
      await service.updateAward('user-1', 'award-1', { documentNumber: 'DOC-2' });
      expect(repository.documentNumberExists).toHaveBeenCalledWith('org-1', 'DOC-2', db);
      expect(repository.updateAwardIf).toHaveBeenCalledWith(
        'award-1',
        { documentNumber: 'DOC-2' },
        db,
      );
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          before: { documentNumber: 'DOC-1', status: 'active' },
          after: { documentNumber: 'DOC-2', status: 'corrected' },
        }),
        db,
      );
    });

    it('moves the award to a new event with the new title and the same date, level, subject', async () => {
      repository.createEvent.mockResolvedValue(eventRow({ id: 'event-2', title: 'Olympiad 2' }));

      await service.updateAward('user-1', 'award-1', { eventTitle: 'Olympiad 2' });

      // The copy is never announced, whatever the original event has.
      expect(repository.createEvent).toHaveBeenCalledWith(
        {
          organizationId: 'org-1',
          title: 'Olympiad 2',
          eventDate: new Date('2026-10-15'),
          level: 'regional',
          subject: 'mathematics',
          ...notAnnounced,
        },
        db,
      );
      expect(repository.updateAwardIf).toHaveBeenCalledWith('award-1', { eventId: 'event-2' }, db);
      expect(audit.record.mock.calls.map(([entry]) => entry)).toEqual([
        {
          actorId: 'user-1',
          entity: 'event',
          entityId: 'event-2',
          action: 'create',
          after: {
            title: 'Olympiad 2',
            date: '2026-10-15',
            level: 'regional',
            subject: 'mathematics',
            ...notAnnouncedAudit,
          },
        },
        {
          actorId: 'user-1',
          entity: 'award',
          entityId: 'award-1',
          action: 'update',
          before: { eventId: 'event-1', eventTitle: 'Olympiad', status: 'active' },
          after: { eventId: 'event-2', eventTitle: 'Olympiad 2', status: 'corrected' },
        },
      ]);
    });

    it('returns the award unchanged when every value is the same, without audit or AI job', async () => {
      repository.findOrganizationAward.mockResolvedValue(awardRow);
      const award = await service.updateAward('user-1', 'award-1', {
        place: 1,
        documentNumber: 'DOC-1',
        eventTitle: 'Olympiad',
      });
      expect(award.status).toBe('active');
      expect(repository.documentNumberExists).not.toHaveBeenCalled();
      expect(repository.createEvent).not.toHaveBeenCalled();
      expect(repository.updateAwardIf).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
      expect(repository.queueAiJob).not.toHaveBeenCalled();
    });

    it('answers 404 NOT_FOUND for an unknown award', async () => {
      repository.findAwardForUpdate.mockResolvedValue(null);
      await expect(
        errorCode(service.updateAward('user-1', 'award-x', { place: 2 })),
      ).resolves.toEqual({ status: 404, code: 'NOT_FOUND' });
      expect(repository.updateAwardIf).not.toHaveBeenCalled();
    });

    it('answers 403 FORBIDDEN for an award of another organization (A2)', async () => {
      repository.findAwardForUpdate.mockResolvedValue(lockedAward({ organizationId: 'org-2' }));
      await expect(
        errorCode(service.updateAward('user-1', 'award-1', { place: 2 })),
      ).resolves.toEqual({ status: 403, code: 'FORBIDDEN' });
      expect(repository.updateAwardIf).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_REVOKED for a revoked award (A4), even with unchanged values', async () => {
      repository.findAwardForUpdate.mockResolvedValue(lockedAward({ status: 'revoked' }));
      await expect(
        errorCode(service.updateAward('user-1', 'award-1', { place: 1 })),
      ).resolves.toEqual({ status: 409, code: 'AWARD_REVOKED' });
      expect(repository.updateAwardIf).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_EXISTS when the new document number is taken', async () => {
      repository.documentNumberExists.mockResolvedValue(true);
      await expect(
        errorCode(service.updateAward('user-1', 'award-1', { documentNumber: 'DOC-2' })),
      ).resolves.toEqual({ status: 409, code: 'AWARD_EXISTS' });
      expect(repository.updateAwardIf).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_EXISTS when the unique index catches a race', async () => {
      repository.updateAwardIf.mockResolvedValue('duplicate');
      await expect(
        errorCode(service.updateAward('user-1', 'award-1', { documentNumber: 'DOC-2' })),
      ).resolves.toEqual({ status: 409, code: 'AWARD_EXISTS' });
      expect(audit.record).not.toHaveBeenCalled();
      expect(repository.queueAiJob).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_REVOKED when the conditional update matches no row', async () => {
      repository.updateAwardIf.mockResolvedValue('conflict');
      await expect(
        errorCode(service.updateAward('user-1', 'award-1', { place: 2 })),
      ).resolves.toEqual({ status: 409, code: 'AWARD_REVOKED' });
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 404 if the award cannot be read back', async () => {
      repository.findOrganizationAward.mockResolvedValue(null);
      await expect(
        errorCode(service.updateAward('user-1', 'award-1', { place: 2 })),
      ).resolves.toEqual({ status: 404, code: 'NOT_FOUND' });
    });
  });
});
