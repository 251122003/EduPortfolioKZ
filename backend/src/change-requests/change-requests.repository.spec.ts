import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';
import { ChangeRequestsRepository } from './change-requests.repository.js';

type Select = Record<string, unknown>;

function argsOf(mock: { mock: { calls: unknown[][] } }): Record<string, unknown> {
  return mock.mock.calls[0]?.[0] as Record<string, unknown>;
}

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

describe('ChangeRequestsRepository', () => {
  const prisma = {
    changeRequest: { findMany: vi.fn(), findUnique: vi.fn() },
  };
  const tx = {
    $queryRaw: vi.fn(),
    award: { findUnique: vi.fn(), updateMany: vi.fn() },
    changeRequest: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
  };
  const db = tx as unknown as DbClient;
  const repository = new ChangeRequestsRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads only the id and IIN hash of the award student', async () => {
    tx.award.findUnique.mockResolvedValue({ studentId: 's-1', student: { iinHash: 'h' } });
    await expect(repository.findAwardStudent('award-1', db)).resolves.toEqual({
      studentId: 's-1',
      iinHash: 'h',
    });
    expect(argsOf(tx.award.findUnique).select).toEqual({
      studentId: true,
      student: { select: { iinHash: true } },
    });

    tx.award.findUnique.mockResolvedValue(null);
    await expect(repository.findAwardStudent('award-x', db)).resolves.toBeNull();
  });

  it('checks for a pending request of the award', async () => {
    tx.changeRequest.findFirst.mockResolvedValue({ id: 'cr-1' });
    await expect(repository.hasPending('award-1', db)).resolves.toBe(true);
    expect(argsOf(tx.changeRequest.findFirst).where).toEqual({
      awardId: 'award-1',
      status: 'pending',
    });
    tx.changeRequest.findFirst.mockResolvedValue(null);
    await expect(repository.hasPending('award-1', db)).resolves.toBe(false);
  });

  it('creates a request with the organization view, without payload or student fields', async () => {
    tx.changeRequest.create.mockResolvedValue({ id: 'cr-1' });
    await repository.create(
      {
        awardId: 'award-1',
        requestedBy: 'user-1',
        type: 'revoke',
        reason: 'x',
        payloadEncrypted: null,
      },
      db,
    );
    const select = argsOf(tx.changeRequest.create).select as Select;
    expect(select).not.toHaveProperty('payload');
    expect(select).not.toHaveProperty('payloadEncrypted');
    const award = (select.award as { select: Select }).select;
    expect(Object.keys(award).sort()).toEqual(['documentNumber', 'event', 'id', 'status']);
  });

  it('maps the partial unique index violation to pending_exists and rethrows anything else', async () => {
    tx.changeRequest.create.mockRejectedValue(uniqueViolation());
    const data = {
      awardId: 'award-1',
      requestedBy: 'user-1',
      type: 'revoke' as const,
      reason: 'x',
      payloadEncrypted: null,
    };
    await expect(repository.create(data, db)).resolves.toBe('pending_exists');

    tx.changeRequest.create.mockRejectedValue(new Error('boom'));
    await expect(repository.create(data, db)).rejects.toThrow('boom');
  });

  it('lists the organization requests newest first, only supported types', async () => {
    prisma.changeRequest.findMany.mockResolvedValue([]);
    await repository.listForOrganization('org-1');
    const args = argsOf(prisma.changeRequest.findMany);
    expect(args.where).toEqual({
      type: { in: ['revoke', 'change_iin'] },
      award: { organizationId: 'org-1' },
    });
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });

  it('lists all requests for the admin pending first, without student fields or award id', async () => {
    prisma.changeRequest.findMany.mockResolvedValue([]);
    await repository.listAll();
    const args = argsOf(prisma.changeRequest.findMany);
    expect(args.orderBy).toEqual([{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }]);
    const award = ((args.select as Select).award as { select: Select }).select;
    expect(Object.keys(award).sort()).toEqual([
      'documentNumber',
      'event',
      'place',
      'status',
      'type',
    ]);
    expect(args.select).not.toHaveProperty('payloadEncrypted');
  });

  it('reads the admin view of one request', async () => {
    prisma.changeRequest.findUnique.mockResolvedValue(null);
    await expect(repository.findAdminView('cr-1')).resolves.toBeNull();
    expect(argsOf(prisma.changeRequest.findUnique).where).toEqual({ id: 'cr-1' });
  });

  it('locks the request row before reading it for review', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    await expect(repository.findForReview('cr-x', db)).resolves.toBeNull();
    expect(tx.changeRequest.findFirst).not.toHaveBeenCalled();

    tx.$queryRaw.mockResolvedValue([{ id: 'cr-1' }]);
    tx.changeRequest.findFirst.mockResolvedValue({ id: 'cr-1' });
    await expect(repository.findForReview('cr-1', db)).resolves.toEqual({ id: 'cr-1' });
    expect(argsOf(tx.changeRequest.findFirst).where).toEqual({
      id: 'cr-1',
      type: { in: ['revoke', 'change_iin'] },
    });
  });

  it('decides only a pending request and clears the payload', async () => {
    tx.changeRequest.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      repository.decideIfPending(
        'cr-1',
        { status: 'rejected', reviewedBy: 'admin-1', reviewComment: 'no' },
        db,
      ),
    ).resolves.toBe(true);
    const args = argsOf(tx.changeRequest.updateMany) as { where: unknown; data: Select };
    expect(args.where).toEqual({ id: 'cr-1', status: 'pending' });
    expect(args.data).toMatchObject({
      status: 'rejected',
      reviewedBy: 'admin-1',
      reviewComment: 'no',
      payloadEncrypted: null,
    });
    expect(args.data.reviewedAt).toBeInstanceOf(Date);

    tx.changeRequest.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      repository.decideIfPending(
        'cr-1',
        { status: 'approved', reviewedBy: 'admin-1', reviewComment: null },
        db,
      ),
    ).resolves.toBe(false);
  });

  it('revokes or moves an award only while it is active or corrected', async () => {
    tx.award.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await expect(repository.revokeAwardIf('award-1', db)).resolves.toBe(true);
    await expect(repository.moveAwardIf('award-1', 's-2', db)).resolves.toBe(false);
    expect(tx.award.updateMany.mock.calls).toEqual([
      [
        {
          where: { id: 'award-1', status: { in: ['active', 'corrected'] } },
          data: { status: 'revoked' },
        },
      ],
      [
        {
          where: { id: 'award-1', status: { in: ['active', 'corrected'] } },
          data: { studentId: 's-2', status: 'corrected' },
        },
      ],
    ]);
  });
});
