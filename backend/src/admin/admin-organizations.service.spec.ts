import { HttpException } from '@nestjs/common';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type {
  AdminOrganizationRow,
  AdminOrganizationsRepository,
} from './admin-organizations.repository.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';
import type { OrgStatusName } from './admin-organizations.types.js';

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

const allowed: readonly (readonly [OrgStatusName, OrgStatusName])[] = [
  ['pending', 'verified'],
  ['pending', 'rejected'],
  ['verified', 'suspended'],
  ['suspended', 'verified'],
];

const forbidden: readonly (readonly [OrgStatusName, OrgStatusName])[] = [
  ['pending', 'pending'],
  ['pending', 'suspended'],
  ['verified', 'pending'],
  ['verified', 'verified'],
  ['verified', 'rejected'],
  ['rejected', 'pending'],
  ['rejected', 'verified'],
  ['rejected', 'rejected'],
  ['rejected', 'suspended'],
  ['suspended', 'pending'],
  ['suspended', 'rejected'],
  ['suspended', 'suspended'],
];

describe('AdminOrganizationsService', () => {
  const repository = {
    listOrganizations: vi.fn(),
    findById: vi.fn(),
    changeStatusIf: vi.fn(),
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
    repository.changeStatusIf.mockResolvedValue(true);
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

  it.each(allowed)(
    'changes %s -> %s and writes the audit entry in the same transaction',
    async (from, to) => {
      repository.findById.mockResolvedValue(row({ status: from }));
      await expect(service.updateStatus('admin-1', 'org-1', to)).resolves.toEqual({
        id: 'org-1',
        name: 'Demo Pending School',
        status: to,
        createdAt: '2026-12-01T09:00:00.000Z',
      });
      expect(repository.findById).toHaveBeenCalledWith('org-1', db);
      expect(repository.changeStatusIf).toHaveBeenCalledWith('org-1', from, to, db);
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'admin-1',
          entity: 'organization',
          entityId: 'org-1',
          action: 'status_change',
          before: { status: from },
          after: { status: to },
        },
        db,
      );
    },
  );

  it('answers 404 NOT_FOUND for an unknown organization', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(errorCode(service.updateStatus('admin-1', 'org-x', 'verified'))).resolves.toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(repository.changeStatusIf).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each(forbidden)('answers 409 for %s -> %s', async (from, to) => {
    repository.findById.mockResolvedValue(row({ status: from }));
    await expect(errorCode(service.updateStatus('admin-1', 'org-1', to))).resolves.toEqual({
      status: 409,
      code: 'ORGANIZATION_STATUS_CONFLICT',
    });
    expect(repository.changeStatusIf).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('answers 409 without an audit entry when a parallel request changed the status first', async () => {
    repository.changeStatusIf.mockResolvedValue(false);
    await expect(errorCode(service.updateStatus('admin-1', 'org-1', 'rejected'))).resolves.toEqual({
      status: 409,
      code: 'ORGANIZATION_STATUS_CONFLICT',
    });
    expect(audit.record).not.toHaveBeenCalled();
  });
});
