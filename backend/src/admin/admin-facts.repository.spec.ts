import type { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';
import { AdminFactsRepository } from './admin-facts.repository.js';

const data = {
  textRu: 'Факт',
  textKk: 'Дерек',
  sourceName: 'UN',
  sourceUrl: 'https://un.org',
  theme: 'world' as const,
  active: true,
};

describe('AdminFactsRepository', () => {
  const prisma = {
    fact: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  };
  const repository = new AdminFactsRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists all facts newest first', async () => {
    prisma.fact.findMany.mockResolvedValue([]);
    await repository.listFacts();
    const args = prisma.fact.findMany.mock.calls[0]?.[0] as { orderBy: unknown; where?: unknown };
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(args.where).toBeUndefined();
  });

  it('finds, creates and updates in the given transaction', async () => {
    const tx = { fact: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() } };
    const db = tx as unknown as DbClient;
    await repository.findById('f-1', db);
    await repository.create(data, db);
    await repository.update('f-1', { active: false }, db);
    expect(tx.fact.findUnique.mock.calls[0]?.[0]).toMatchObject({ where: { id: 'f-1' } });
    expect(tx.fact.create.mock.calls[0]?.[0]).toMatchObject({ data });
    expect(tx.fact.update.mock.calls[0]?.[0]).toMatchObject({
      where: { id: 'f-1' },
      data: { active: false },
    });
    expect(prisma.fact.findUnique).not.toHaveBeenCalled();
    expect(prisma.fact.create).not.toHaveBeenCalled();
    expect(prisma.fact.update).not.toHaveBeenCalled();
  });

  it('deletes by id in the given transaction and returns the count', async () => {
    const tx = { fact: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) } };
    await expect(repository.delete('f-1', tx as unknown as DbClient)).resolves.toBe(1);
    expect(tx.fact.deleteMany).toHaveBeenCalledWith({ where: { id: 'f-1' } });
  });
});
