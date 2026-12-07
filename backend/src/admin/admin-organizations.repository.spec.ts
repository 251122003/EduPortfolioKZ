import type { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';
import { AdminOrganizationsRepository } from './admin-organizations.repository.js';

const select = { id: true, name: true, status: true, createdAt: true };

describe('AdminOrganizationsRepository', () => {
  const prisma = {
    organization: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  };
  const repository = new AdminOrganizationsRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists organizations pending first, newest first, with only four fields', async () => {
    prisma.organization.findMany.mockResolvedValue([]);
    await expect(repository.listOrganizations()).resolves.toEqual([]);
    expect(prisma.organization.findMany).toHaveBeenCalledWith({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select,
    });
  });

  it('finds one organization by id with the same fields', async () => {
    prisma.organization.findUnique.mockResolvedValue(null);
    await expect(repository.findById('org-1')).resolves.toBeNull();
    expect(prisma.organization.findUnique).toHaveBeenCalledWith({ where: { id: 'org-1' }, select });
  });

  it('changes the status only while it is still the expected one, in the given transaction', async () => {
    const tx = { organization: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } };
    await expect(
      repository.changeStatusIf('org-1', 'verified', 'suspended', tx as unknown as DbClient),
    ).resolves.toBe(true);
    expect(tx.organization.updateMany).toHaveBeenCalledWith({
      where: { id: 'org-1', status: 'verified' },
      data: { status: 'suspended' },
    });
    expect(prisma.organization.updateMany).not.toHaveBeenCalled();
  });

  it('reports false when the status was changed by someone else', async () => {
    prisma.organization.updateMany.mockResolvedValue({ count: 0 });
    await expect(repository.changeStatusIf('org-1', 'pending', 'verified')).resolves.toBe(false);
  });
});
