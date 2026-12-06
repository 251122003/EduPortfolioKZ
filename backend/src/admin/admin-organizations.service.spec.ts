import { HttpException } from '@nestjs/common';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type {
  AdminOrganizationRow,
  AdminOrganizationsRepository,
} from './admin-organizations.repository.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';

const db = {} as DbClient;

function row(overrides: Partial<AdminOrganizationRow> = {}): AdminOrganizationRow {
  return {
    id: 'org-1',
    name: 'Demo Pending School',
    status: 'pending',
    createdAt: new Date('2026-12-01T09:00:00.000Z'),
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

describe('AdminOrganizationsService', () => {
  const repository = {
    listOrganizations: vi.fn(),
    findById: vi.fn(),
    verifyIfPending: vi.fn(),
  };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn((work: (client: DbClient) => Promise<unknown>) => work(db)),
  };
  const service = new AdminOrganizationsService(
    repository as unknown as AdminOrganizationsRepository,
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.findById.mockResolvedValue(row());
    repository.verifyIfPending.mockResolvedValue(true);
  });

  it('lists organizations with only id, name, status and an ISO date', async () => {
    repository.listOrganizations.mockResolvedValue([
      row(),
      row({ id: 'org-2', name: 'Other', status: 'verified' }),
    ]);
    await expect(service.listOrganizations()).resolves.toEqual({
      organizations: [
        {
          id: 'org-1',
          name: 'Demo Pending School',
          status: 'pending',
          createdAt: '2026-12-01T09:00:00.000Z',
        },
        { id: 'org-2', name: 'Other', status: 'verified', createdAt: '2026-12-01T09:00:00.000Z' },
      ],
    });
  });

  it('verifies a pending organization and writes the audit entry in the same transaction', async () => {
    await expect(service.updateStatus('admin-1', 'org-1', 'verified')).resolves.toEqual({
      id: 'org-1',
      name: 'Demo Pending School',
      status: 'verified',
      createdAt: '2026-12-01T09:00:00.000Z',
    });
    expect(repository.findById).toHaveBeenCalledWith('org-1', db);
    expect(repository.verifyIfPending).toHaveBeenCalledWith('org-1', db);
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: 'admin-1',
        entity: 'organization',
        entityId: 'org-1',
        action: 'status_change',
        before: { status: 'pending' },
        after: { status: 'verified' },
      },
      db,
    );
  });

  it('answers 404 NOT_FOUND for an unknown organization', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(errorCode(service.updateStatus('admin-1', 'org-x', 'verified'))).resolves.toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(repository.verifyIfPending).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each(['verified', 'rejected', 'suspended'] as const)(
    'answers 409 when the organization is already %s',
    async (current) => {
      repository.findById.mockResolvedValue(row({ status: current }));
      await expect(
        errorCode(service.updateStatus('admin-1', 'org-1', 'verified')),
      ).resolves.toEqual({ status: 409, code: 'ORGANIZATION_STATUS_CONFLICT' });
      expect(repository.verifyIfPending).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    },
  );

  it.each(['pending', 'rejected', 'suspended'] as const)(
    'answers 409 for pending -> %s',
    async (target) => {
      await expect(errorCode(service.updateStatus('admin-1', 'org-1', target))).resolves.toEqual({
        status: 409,
        code: 'ORGANIZATION_STATUS_CONFLICT',
      });
      expect(repository.verifyIfPending).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    },
  );

  it('answers 409 without an audit entry when a parallel request verified it first', async () => {
    repository.verifyIfPending.mockResolvedValue(false);
    await expect(errorCode(service.updateStatus('admin-1', 'org-1', 'verified'))).resolves.toEqual({
      status: 409,
      code: 'ORGANIZATION_STATUS_CONFLICT',
    });
    expect(audit.record).not.toHaveBeenCalled();
  });
});
