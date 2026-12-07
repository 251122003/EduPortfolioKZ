import type { DbClient } from '../../prisma/transaction-runner.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { UserRepository } from './user.repository.js';

// GET /auth/me data (FR-12): only the listed columns are read, so IIN, phone and hashes never leave the database.
describe('UserRepository.findProfile', () => {
  const user = { findUnique: vi.fn() };
  const db = { user } as unknown as DbClient;
  const repository = new UserRepository({} as PrismaService);

  it('selects the student id and full name, never IIN, phone or hashes', async () => {
    user.findUnique.mockResolvedValue(null);
    await repository.findProfile('user-1', db);

    expect(user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: {
        id: true,
        role: true,
        locale: true,
        student: { select: { id: true, fullName: true } },
        organization: { select: { id: true, name: true, status: true } },
      },
    });
    expect(JSON.stringify(user.findUnique.mock.calls[0])).not.toMatch(/iin|phone|hash|encrypted/i);
  });
});
