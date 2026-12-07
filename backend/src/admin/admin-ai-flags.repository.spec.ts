import type { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';
import { AdminAiFlagsRepository } from './admin-ai-flags.repository.js';

type Select = Record<string, unknown>;

function selectOf(mock: { mock: { calls: unknown[][] } }): Select {
  const args = mock.mock.calls[0]?.[0] as { select: Select };
  return args.select;
}

describe('AdminAiFlagsRepository', () => {
  const prisma = {
    aiFlag: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  };
  const repository = new AdminAiFlagsRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists flags open first, newest first, with award data but no student fields', async () => {
    prisma.aiFlag.findMany.mockResolvedValue([]);
    await expect(repository.listFlags()).resolves.toEqual([]);
    const args = prisma.aiFlag.findMany.mock.calls[0]?.[0] as { orderBy: unknown };
    expect(args.orderBy).toEqual([{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }]);

    const select = selectOf(prisma.aiFlag.findMany);
    expect(Object.keys(select).sort()).toEqual(
      ['award', 'createdAt', 'id', 'model', 'reasons', 'score', 'status'].sort(),
    );
    const award = (select.award as { select: Select }).select;
    expect(Object.keys(award).sort()).toEqual(
      ['documentNumber', 'event', 'place', 'status', 'type'].sort(),
    );
    expect(award).not.toHaveProperty('student');
    expect(award).not.toHaveProperty('studentId');
  });

  it('finds one flag by id with the same fields', async () => {
    prisma.aiFlag.findMany.mockResolvedValue([]);
    prisma.aiFlag.findUnique.mockResolvedValue(null);
    await repository.listFlags();
    await expect(repository.findById('flag-1')).resolves.toBeNull();
    const args = prisma.aiFlag.findUnique.mock.calls[0]?.[0] as { where: unknown };
    expect(args.where).toEqual({ id: 'flag-1' });
    expect(selectOf(prisma.aiFlag.findUnique)).toEqual(selectOf(prisma.aiFlag.findMany));
  });

  it('reviews the flag only while it is open, in the given transaction', async () => {
    const tx = { aiFlag: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } };
    await expect(
      repository.reviewIfOpen('flag-1', 'confirmed', 'admin-1', tx as unknown as DbClient),
    ).resolves.toBe(true);
    expect(tx.aiFlag.updateMany).toHaveBeenCalledWith({
      where: { id: 'flag-1', status: 'open' },
      data: { status: 'confirmed', reviewedBy: 'admin-1' },
    });
    expect(prisma.aiFlag.updateMany).not.toHaveBeenCalled();
  });

  it('reports false when the flag was reviewed by someone else', async () => {
    prisma.aiFlag.updateMany.mockResolvedValue({ count: 0 });
    await expect(repository.reviewIfOpen('flag-1', 'dismissed', 'admin-1')).resolves.toBe(false);
  });
});
