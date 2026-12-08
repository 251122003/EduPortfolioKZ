import type { PrismaService } from '../prisma/prisma.service.js';
import { FactsRepository } from './facts.repository.js';

describe('FactsRepository', () => {
  it('reads only active facts in rotation order', async () => {
    const prisma = { fact: { findMany: vi.fn().mockResolvedValue([]) } };
    const repository = new FactsRepository(prisma as unknown as PrismaService);
    await expect(repository.findActive()).resolves.toEqual([]);
    const args = prisma.fact.findMany.mock.calls[0]?.[0] as { where: unknown; orderBy: unknown };
    expect(args.where).toEqual({ active: true });
    expect(args.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
  });
});
