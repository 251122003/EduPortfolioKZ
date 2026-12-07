import { HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { IdentityCrypto } from '../common/identity/identity-crypto.js';
import { iinCheckDigit } from '../common/identity/iin.js';
import { participantDataMismatch } from '../organization-awards/organization-awards.errors.js';
import type {
  AwardForUpdateRow,
  OrganizationAwardsRepository,
} from '../organization-awards/organization-awards.repository.js';
import type { ParticipantResolver } from '../organization-awards/participant-resolver.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type {
  AdminChangeRequestRow,
  ChangeRequestForReviewRow,
  ChangeRequestsRepository,
  OrganizationChangeRequestRow,
} from './change-requests.repository.js';
import { ChangeRequestsService } from './change-requests.service.js';

const crypto = new IdentityCrypto(randomBytes(32).toString('hex'), randomBytes(32).toString('hex'));
const db = {} as DbClient;

/** A synthetic IIN with a valid check digit (born 15 March 2008), belongs to nobody. */
function syntheticIin(serial: string): string {
  for (let n = Number(serial); ; n += 1) {
    const first11 = `0803156${String(n).padStart(4, '0')}`;
    const check = iinCheckDigit(first11);
    if (check !== null) {
      return `${first11}${check}`;
    }
  }
}

const OLD_IIN = syntheticIin('0001');
const NEW_IIN = syntheticIin('0500');
const participant = { iin: NEW_IIN, fullName: 'Жаңа Қатысушы', phone: '+77010000002' };

const orgRow: OrganizationChangeRequestRow = {
  id: 'cr-1',
  type: 'change_iin',
  status: 'pending',
  reason: 'Typo in IIN',
  reviewComment: null,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  reviewedAt: null,
  award: {
    id: 'award-1',
    documentNumber: 'DOC-1',
    status: 'active',
    event: { title: 'Olympiad', eventDate: new Date('2026-10-15') },
  },
};

const adminRow: AdminChangeRequestRow = {
  id: 'cr-1',
  type: 'revoke',
  status: 'approved',
  reason: 'Fake diploma',
  reviewComment: null,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  reviewedAt: new Date('2026-12-02T10:00:00.000Z'),
  award: {
    documentNumber: 'DOC-1',
    type: 'diploma',
    place: 1,
    status: 'revoked',
    event: {
      title: 'Olympiad',
      eventDate: new Date('2026-10-15'),
      level: 'regional',
      organization: { name: 'School 1' },
    },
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

function pendingRequest(
  overrides: Partial<ChangeRequestForReviewRow> = {},
): ChangeRequestForReviewRow {
  return {
    id: 'cr-1',
    awardId: 'award-1',
    type: 'revoke',
    status: 'pending',
    payloadEncrypted: null,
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

describe('ChangeRequestsService', () => {
  const repository = {
    findAwardStudent: vi.fn(),
    hasPending: vi.fn(),
    create: vi.fn(),
    listForOrganization: vi.fn(),
    listAll: vi.fn(),
    findAdminView: vi.fn(),
    findForReview: vi.fn(),
    decideIfPending: vi.fn(),
    revokeAwardIf: vi.fn(),
    moveAwardIf: vi.fn(),
  };
  const awards = { findOrganizationOfUser: vi.fn(), findAwardForUpdate: vi.fn() };
  const participants = { lookup: vi.fn(), findOrCreate: vi.fn() };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn((work: (client: DbClient) => Promise<unknown>) => work(db)),
  };
  const service = new ChangeRequestsService(
    repository as unknown as ChangeRequestsRepository,
    awards as unknown as OrganizationAwardsRepository,
    participants as unknown as ParticipantResolver,
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
    crypto,
  );

  function auditEntries(): string[] {
    return audit.record.mock.calls.map(
      ([entry]) =>
        `${(entry as { entity: string }).entity}:${(entry as { action: string }).action}`,
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    awards.findOrganizationOfUser.mockResolvedValue({ id: 'org-1', status: 'verified' });
    awards.findAwardForUpdate.mockResolvedValue(lockedAward());
    repository.hasPending.mockResolvedValue(false);
    repository.create.mockResolvedValue(orgRow);
    repository.findAwardStudent.mockResolvedValue({
      studentId: 'student-old',
      iinHash: crypto.hash('iin', OLD_IIN),
    });
    repository.findForReview.mockResolvedValue(pendingRequest());
    repository.decideIfPending.mockResolvedValue(true);
    repository.revokeAwardIf.mockResolvedValue(true);
    repository.moveAwardIf.mockResolvedValue(true);
    repository.findAdminView.mockResolvedValue(adminRow);
    participants.lookup.mockResolvedValue({ kind: 'new' });
    participants.findOrCreate.mockResolvedValue('student-new');
  });

  describe('create', () => {
    const revokeInput = { awardId: 'award-1', type: 'revoke' as const, reason: 'Fake diploma' };
    const changeIinInput = {
      awardId: 'award-1',
      type: 'change_iin' as const,
      reason: 'Typo in IIN',
      payload: participant,
    };

    it('creates a pending revoke request with an audit entry and no payload', async () => {
      repository.create.mockResolvedValue({ ...orgRow, type: 'revoke' });
      const created = await service.create('user-1', revokeInput);

      expect(created).toEqual({
        id: 'cr-1',
        type: 'revoke',
        status: 'pending',
        reason: 'Typo in IIN',
        reviewComment: null,
        createdAt: '2026-12-01T10:00:00.000Z',
        reviewedAt: null,
        award: {
          id: 'award-1',
          documentNumber: 'DOC-1',
          status: 'active',
          event: { title: 'Olympiad', date: '2026-10-15' },
        },
      });
      expect(awards.findAwardForUpdate).toHaveBeenCalledWith('award-1', db);
      expect(repository.create).toHaveBeenCalledWith(
        {
          awardId: 'award-1',
          requestedBy: 'user-1',
          type: 'revoke',
          reason: 'Fake diploma',
          payloadEncrypted: null,
        },
        db,
      );
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'user-1',
          entity: 'change_request',
          entityId: 'cr-1',
          action: 'create',
          after: { awardId: 'award-1', type: 'revoke', status: 'pending' },
        },
        db,
      );
    });

    it('stores the change_iin payload only encrypted and never audits or returns it', async () => {
      const created = await service.create('user-1', changeIinInput);

      const data = repository.create.mock.calls[0][0] as { payloadEncrypted: Uint8Array };
      expect(Buffer.from(data.payloadEncrypted).toString('latin1')).not.toContain(NEW_IIN);
      expect(JSON.parse(crypto.decrypt(data.payloadEncrypted))).toEqual(participant);
      expect(participants.lookup).toHaveBeenCalledWith(participant, db);
      expect(participants.findOrCreate).not.toHaveBeenCalled();
      const visible = JSON.stringify([created, audit.record.mock.calls]);
      expect(visible).not.toContain(NEW_IIN);
      expect(visible).not.toContain(participant.phone);
      expect(visible).not.toContain('Қатысушы');
    });

    it.each(['pending', 'rejected', 'suspended'])(
      'answers 403 ORGANIZATION_NOT_VERIFIED to a %s organization',
      async (status) => {
        awards.findOrganizationOfUser.mockResolvedValue({ id: 'org-1', status });
        await expect(errorCode(service.create('user-1', revokeInput))).resolves.toEqual({
          status: 403,
          code: 'ORGANIZATION_NOT_VERIFIED',
        });
        expect(transactions.run).not.toHaveBeenCalled();
      },
    );

    it('answers 404 NOT_FOUND for an unknown award', async () => {
      awards.findAwardForUpdate.mockResolvedValue(null);
      await expect(errorCode(service.create('user-1', revokeInput))).resolves.toEqual({
        status: 404,
        code: 'NOT_FOUND',
      });
    });

    it('answers 403 FORBIDDEN for an award of another organization (A2)', async () => {
      awards.findAwardForUpdate.mockResolvedValue(lockedAward({ organizationId: 'org-2' }));
      await expect(errorCode(service.create('user-1', revokeInput))).resolves.toEqual({
        status: 403,
        code: 'FORBIDDEN',
      });
      expect(repository.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_REVOKED for a revoked award (A4)', async () => {
      awards.findAwardForUpdate.mockResolvedValue(lockedAward({ status: 'revoked' }));
      await expect(errorCode(service.create('user-1', revokeInput))).resolves.toEqual({
        status: 409,
        code: 'AWARD_REVOKED',
      });
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('answers 409 CHANGE_REQUEST_PENDING when the award already has a pending request', async () => {
      repository.hasPending.mockResolvedValue(true);
      await expect(errorCode(service.create('user-1', revokeInput))).resolves.toEqual({
        status: 409,
        code: 'CHANGE_REQUEST_PENDING',
      });
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('answers 409 CHANGE_REQUEST_PENDING when the unique index catches a race', async () => {
      repository.create.mockResolvedValue('pending_exists');
      await expect(errorCode(service.create('user-1', revokeInput))).resolves.toEqual({
        status: 409,
        code: 'CHANGE_REQUEST_PENDING',
      });
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 409 SAME_IIN when the award already belongs to this IIN', async () => {
      repository.findAwardStudent.mockResolvedValue({
        studentId: 'student-old',
        iinHash: crypto.hash('iin', NEW_IIN),
      });
      await expect(errorCode(service.create('user-1', changeIinInput))).resolves.toEqual({
        status: 409,
        code: 'SAME_IIN',
      });
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('answers 409 PARTICIPANT_DATA_MISMATCH for a known IIN with other data', async () => {
      participants.lookup.mockRejectedValue(participantDataMismatch());
      await expect(errorCode(service.create('user-1', changeIinInput))).resolves.toEqual({
        status: 409,
        code: 'PARTICIPANT_DATA_MISMATCH',
      });
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('lists', () => {
    it('lists the requests of the own organization', async () => {
      repository.listForOrganization.mockResolvedValue([orgRow]);
      const result = await service.listOwn('user-1');
      expect(result.changeRequests).toHaveLength(1);
      expect(result.changeRequests[0].type).toBe('change_iin');
      expect(repository.listForOrganization).toHaveBeenCalledWith('org-1');
    });

    it('answers 403 to an organization that is not verified', async () => {
      awards.findOrganizationOfUser.mockResolvedValue(null);
      await expect(errorCode(service.listOwn('user-1'))).resolves.toEqual({
        status: 403,
        code: 'ORGANIZATION_NOT_VERIFIED',
      });
    });

    it('lists every request for the admin without the award id or student data', async () => {
      repository.listAll.mockResolvedValue([adminRow]);
      await expect(service.listAll()).resolves.toEqual({
        changeRequests: [
          {
            id: 'cr-1',
            type: 'revoke',
            status: 'approved',
            reason: 'Fake diploma',
            reviewComment: null,
            createdAt: '2026-12-01T10:00:00.000Z',
            reviewedAt: '2026-12-02T10:00:00.000Z',
            organization: { name: 'School 1' },
            award: {
              documentNumber: 'DOC-1',
              type: 'diploma',
              place: 1,
              status: 'revoked',
              event: { title: 'Olympiad', date: '2026-10-15', level: 'regional' },
            },
          },
        ],
      });
    });

    it('fails on a merge_duplicates row, which the repository never reads', async () => {
      repository.listAll.mockResolvedValue([{ ...adminRow, type: 'merge_duplicates' }]);
      await expect(service.listAll()).rejects.toThrow('Unsupported change request type');
    });
  });

  describe('review', () => {
    it('rejects with a comment and leaves the award as it is (A3)', async () => {
      repository.findAdminView.mockResolvedValue({
        ...adminRow,
        status: 'rejected',
        reviewComment: 'No proof',
      });
      const result = await service.review('admin-1', 'cr-1', {
        decision: 'reject',
        comment: 'No proof',
      });

      expect(result.status).toBe('rejected');
      expect(awards.findAwardForUpdate).not.toHaveBeenCalled();
      expect(repository.revokeAwardIf).not.toHaveBeenCalled();
      expect(repository.moveAwardIf).not.toHaveBeenCalled();
      expect(repository.decideIfPending).toHaveBeenCalledWith(
        'cr-1',
        { status: 'rejected', reviewedBy: 'admin-1', reviewComment: 'No proof' },
        db,
      );
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'admin-1',
          entity: 'change_request',
          entityId: 'cr-1',
          action: 'status_change',
          before: { status: 'pending' },
          after: { status: 'rejected', reviewComment: 'No proof' },
        },
        db,
      );
    });

    it('approves a revoke: the award becomes revoked, both changes are audited', async () => {
      const result = await service.review('admin-1', 'cr-1', { decision: 'approve' });

      expect(result.award.status).toBe('revoked');
      expect(repository.revokeAwardIf).toHaveBeenCalledWith('award-1', db);
      expect(audit.record.mock.calls.map(([entry]) => entry)).toEqual([
        {
          actorId: 'admin-1',
          entity: 'award',
          entityId: 'award-1',
          action: 'status_change',
          before: { status: 'active' },
          after: { status: 'revoked', changeRequestId: 'cr-1' },
        },
        {
          actorId: 'admin-1',
          entity: 'change_request',
          entityId: 'cr-1',
          action: 'status_change',
          before: { status: 'pending' },
          after: { status: 'approved', reviewComment: null },
        },
      ]);
    });

    it('approves a change of IIN: the award moves to the student and becomes corrected', async () => {
      repository.findForReview.mockResolvedValue(
        pendingRequest({
          type: 'change_iin',
          payloadEncrypted: crypto.encrypt(JSON.stringify(participant)),
        }),
      );
      repository.findAdminView.mockResolvedValue({
        ...adminRow,
        type: 'change_iin',
        award: { ...adminRow.award, status: 'corrected' },
      });

      const result = await service.review('admin-1', 'cr-1', {
        decision: 'approve',
        comment: 'Checked',
      });

      expect(result.type).toBe('change_iin');
      expect(participants.findOrCreate).toHaveBeenCalledWith('admin-1', participant, db);
      expect(repository.moveAwardIf).toHaveBeenCalledWith('award-1', 'student-new', db);
      expect(auditEntries()).toEqual(['award:update', 'change_request:status_change']);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: 'award',
          before: { studentId: 'student-old', status: 'active' },
          after: { studentId: 'student-new', status: 'corrected', changeRequestId: 'cr-1' },
        }),
        db,
      );
      const visible = JSON.stringify([result, audit.record.mock.calls]);
      expect(visible).not.toContain(NEW_IIN);
      expect(visible).not.toContain(participant.phone);
      expect(visible).not.toContain('Қатысушы');
    });

    it('keeps the request pending when the IIN became taken by another participant', async () => {
      repository.findForReview.mockResolvedValue(
        pendingRequest({
          type: 'change_iin',
          payloadEncrypted: crypto.encrypt(JSON.stringify(participant)),
        }),
      );
      participants.lookup.mockRejectedValue(participantDataMismatch());
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'approve' })),
      ).resolves.toEqual({ status: 409, code: 'PARTICIPANT_DATA_MISMATCH' });
      expect(repository.moveAwardIf).not.toHaveBeenCalled();
      expect(repository.decideIfPending).not.toHaveBeenCalled();
    });

    it('fails without leaking anything when a change_iin request has no payload', async () => {
      repository.findForReview.mockResolvedValue(pendingRequest({ type: 'change_iin' }));
      await expect(service.review('admin-1', 'cr-1', { decision: 'approve' })).rejects.toThrow(
        'change_iin request without payload',
      );
    });

    it('fails when the decrypted payload has an unknown shape', async () => {
      repository.findForReview.mockResolvedValue(
        pendingRequest({
          type: 'change_iin',
          payloadEncrypted: crypto.encrypt(JSON.stringify({ iin: 'bad' })),
        }),
      );
      await expect(service.review('admin-1', 'cr-1', { decision: 'approve' })).rejects.toThrow(
        'change_iin payload has an unknown shape',
      );
    });

    it('answers 404 NOT_FOUND for an unknown request', async () => {
      repository.findForReview.mockResolvedValue(null);
      await expect(
        errorCode(service.review('admin-1', 'cr-x', { decision: 'approve' })),
      ).resolves.toEqual({ status: 404, code: 'NOT_FOUND' });
    });

    it.each(['approved', 'rejected'] as const)(
      'answers 409 CHANGE_REQUEST_STATUS_CONFLICT for an %s request',
      async (status) => {
        repository.findForReview.mockResolvedValue(pendingRequest({ status }));
        await expect(
          errorCode(service.review('admin-1', 'cr-1', { decision: 'reject', comment: 'x' })),
        ).resolves.toEqual({ status: 409, code: 'CHANGE_REQUEST_STATUS_CONFLICT' });
        expect(repository.decideIfPending).not.toHaveBeenCalled();
      },
    );

    it('answers 409 CHANGE_REQUEST_STATUS_CONFLICT when a parallel decision was first', async () => {
      repository.decideIfPending.mockResolvedValue(false);
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'reject', comment: 'x' })),
      ).resolves.toEqual({ status: 409, code: 'CHANGE_REQUEST_STATUS_CONFLICT' });
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_REVOKED when the award is already revoked', async () => {
      awards.findAwardForUpdate.mockResolvedValue(lockedAward({ status: 'revoked' }));
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'approve' })),
      ).resolves.toEqual({ status: 409, code: 'AWARD_REVOKED' });
      expect(repository.decideIfPending).not.toHaveBeenCalled();
    });

    it('answers 409 AWARD_REVOKED when the conditional revoke matches no row', async () => {
      repository.revokeAwardIf.mockResolvedValue(false);
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'approve' })),
      ).resolves.toEqual({ status: 409, code: 'AWARD_REVOKED' });
    });

    it('answers 409 AWARD_REVOKED when the conditional move matches no row', async () => {
      repository.findForReview.mockResolvedValue(
        pendingRequest({
          type: 'change_iin',
          payloadEncrypted: crypto.encrypt(JSON.stringify(participant)),
        }),
      );
      repository.moveAwardIf.mockResolvedValue(false);
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'approve' })),
      ).resolves.toEqual({ status: 409, code: 'AWARD_REVOKED' });
    });

    it('answers 404 if the award or the request cannot be read', async () => {
      awards.findAwardForUpdate.mockResolvedValue(null);
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'approve' })),
      ).resolves.toEqual({ status: 404, code: 'NOT_FOUND' });

      awards.findAwardForUpdate.mockResolvedValue(lockedAward());
      repository.findAdminView.mockResolvedValue(null);
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'reject', comment: 'x' })),
      ).resolves.toEqual({ status: 404, code: 'NOT_FOUND' });
    });

    it('answers 404 if the award student cannot be read for a change of IIN', async () => {
      repository.findForReview.mockResolvedValue(
        pendingRequest({
          type: 'change_iin',
          payloadEncrypted: crypto.encrypt(JSON.stringify(participant)),
        }),
      );
      repository.findAwardStudent.mockResolvedValue(null);
      await expect(
        errorCode(service.review('admin-1', 'cr-1', { decision: 'approve' })),
      ).resolves.toEqual({ status: 404, code: 'NOT_FOUND' });
    });
  });
});
