import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { OrganizationsRepository } from './organizations.repository.js';

const newOrganization = {
  name: 'Test School',
  bin: '900000000001',
  type: 'school',
  contact: 'Director',
};

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

describe('OrganizationsRepository', () => {
  const prisma = {
    organization: { create: vi.fn() },
    user: { create: vi.fn() },
  };
  const repository = new OrganizationsRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates an organization and selects only id and status', async () => {
    prisma.organization.create.mockResolvedValue({ id: 'org-1', status: 'pending' });
    await expect(repository.createOrganization(newOrganization)).resolves.toEqual({
      id: 'org-1',
      status: 'pending',
    });
    expect(prisma.organization.create).toHaveBeenCalledWith({
      data: newOrganization,
      select: { id: true, status: true },
    });
  });

  it('returns null when the BIN is taken', async () => {
    prisma.organization.create.mockRejectedValue(uniqueViolation());
    await expect(repository.createOrganization(newOrganization)).resolves.toBeNull();
  });

  it('creates a staff user with role organization and selects only the id', async () => {
    prisma.user.create.mockResolvedValue({ id: 'user-1' });
    const data = { login: 'staff@school.test', passwordHash: 'hash', organizationId: 'org-1' };
    await expect(repository.createStaffUser(data)).resolves.toEqual({ id: 'user-1' });
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: { ...data, role: 'organization' },
      select: { id: true },
    });
  });

  it('returns null when the login is taken', async () => {
    prisma.user.create.mockRejectedValue(uniqueViolation());
    await expect(
      repository.createStaffUser({ login: 'a@b.test', passwordHash: 'h', organizationId: 'o' }),
    ).resolves.toBeNull();
  });

  it('passes other database errors on', async () => {
    const error = new Error('connection lost');
    prisma.organization.create.mockRejectedValue(error);
    prisma.user.create.mockRejectedValue(error);
    await expect(repository.createOrganization(newOrganization)).rejects.toBe(error);
    await expect(
      repository.createStaffUser({ login: 'a@b.test', passwordHash: 'h', organizationId: 'o' }),
    ).rejects.toBe(error);
  });
});
