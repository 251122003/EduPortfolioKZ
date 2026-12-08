import { HttpException } from '@nestjs/common';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type { RegisterOrganizationInput } from './organizations.contracts.js';
import type { OrganizationsRepository } from './organizations.repository.js';
import { OrganizationsService } from './organizations.service.js';

const db = {} as DbClient;
const PASSWORD = 'Correct-Horse-1';

const input: RegisterOrganizationInput = {
  name: 'Test School',
  bin: '900000000001',
  type: 'school',
  contact: 'Director',
  email: 'staff@school.test',
  password: PASSWORD,
};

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

describe('OrganizationsService', () => {
  const repository = { createOrganization: vi.fn(), createStaffUser: vi.fn() };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn((work: (client: DbClient) => Promise<unknown>) => work(db)),
  };
  const service = new OrganizationsService(
    repository as unknown as OrganizationsRepository,
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.createOrganization.mockResolvedValue({ id: 'org-1', status: 'pending' });
    repository.createStaffUser.mockResolvedValue({ id: 'user-1' });
  });

  it('creates the organization and the staff user and returns only id and status', async () => {
    await expect(service.register(input)).resolves.toEqual({ id: 'org-1', status: 'pending' });
    expect(repository.createOrganization).toHaveBeenCalledWith(
      { name: 'Test School', bin: '900000000001', type: 'school', contact: 'Director' },
      db,
    );
    const [staff] = repository.createStaffUser.mock.calls[0] as [
      { login: string; passwordHash: string; organizationId: string },
    ];
    expect(staff.login).toBe('staff@school.test');
    expect(staff.organizationId).toBe('org-1');
    expect(staff.passwordHash).toMatch(/^\$argon2/);
    expect(staff.passwordHash).not.toContain(PASSWORD);
  });

  it('writes two audit entries without password, hash, email or contact', async () => {
    await service.register(input);
    expect(audit.record).toHaveBeenCalledTimes(2);
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: 'user-1',
        entity: 'organization',
        entityId: 'org-1',
        action: 'create',
        after: { name: 'Test School', bin: '900000000001', type: 'school', status: 'pending' },
      },
      db,
    );
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: 'user-1',
        entity: 'user',
        entityId: 'user-1',
        action: 'create',
        after: { role: 'organization', organizationId: 'org-1' },
      },
      db,
    );
    const logged = JSON.stringify(audit.record.mock.calls);
    for (const secret of [PASSWORD, 'argon2', 'staff@school.test', 'Director']) {
      expect(logged).not.toContain(secret);
    }
  });

  it('answers 409 ORGANIZATION_BIN_EXISTS and creates no user when the BIN is taken', async () => {
    repository.createOrganization.mockResolvedValue(null);
    await expect(errorCode(service.register(input))).resolves.toEqual({
      status: 409,
      code: 'ORGANIZATION_BIN_EXISTS',
    });
    expect(repository.createStaffUser).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('answers 409 LOGIN_EXISTS and writes no audit entry when the email is taken', async () => {
    repository.createStaffUser.mockResolvedValue(null);
    await expect(errorCode(service.register(input))).resolves.toEqual({
      status: 409,
      code: 'LOGIN_EXISTS',
    });
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('OrganizationsService public reads (FE-28)', () => {
  const repository = { findVerifiedById: vi.fn(), findVerified: vi.fn() };
  const service = new OrganizationsService(
    repository as unknown as OrganizationsRepository,
    {} as AuditLogRepository,
    {} as TransactionRunner,
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps a verified organization: event day as YYYY-MM-DD, createdAt as ISO', async () => {
    repository.findVerifiedById.mockResolvedValue({
      id: 'org-1',
      name: 'Demo Olympiad Center',
      type: 'organizer',
      contact: 'info@center.test',
      createdAt: new Date('2026-01-10T08:00:00.000Z'),
      events: [
        {
          title: 'Regional Olympiad',
          subject: 'mathematics',
          eventDate: new Date('2026-10-15T00:00:00.000Z'),
          level: 'regional',
        },
      ],
    });

    await expect(service.getPublic('org-1')).resolves.toEqual({
      id: 'org-1',
      name: 'Demo Olympiad Center',
      type: 'organizer',
      contact: 'info@center.test',
      createdAt: '2026-01-10T08:00:00.000Z',
      events: [
        {
          title: 'Regional Olympiad',
          subject: 'mathematics',
          date: '2026-10-15',
          level: 'regional',
        },
      ],
    });
    expect(repository.findVerifiedById).toHaveBeenCalledWith('org-1');
  });

  it('answers 404 NOT_FOUND for an unknown or not verified organization', async () => {
    repository.findVerifiedById.mockResolvedValue(null);
    await expect(errorCode(service.getPublic('org-2'))).resolves.toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('lists organizations and shows an unknown type as other', async () => {
    repository.findVerified.mockResolvedValue([
      { id: 'org-1', name: 'Alpha', type: 'school' },
      { id: 'org-2', name: 'Beta', type: 'legacy-value' },
    ]);
    await expect(service.listPublic()).resolves.toEqual({
      organizations: [
        { id: 'org-1', name: 'Alpha', type: 'school' },
        { id: 'org-2', name: 'Beta', type: 'other' },
      ],
    });
  });
});
