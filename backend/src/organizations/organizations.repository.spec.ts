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

describe('OrganizationsRepository public reads (FE-28)', () => {
  const prisma = {
    organization: { findFirst: vi.fn(), findMany: vi.fn() },
  };
  const repository = new OrganizationsRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('finds only a verified organization with its 50 newest events and no private fields', async () => {
    prisma.organization.findFirst.mockResolvedValue(null);
    await expect(repository.findVerifiedById('org-1')).resolves.toBeNull();
    expect(prisma.organization.findFirst).toHaveBeenCalledWith({
      where: { id: 'org-1', status: 'verified' },
      select: {
        id: true,
        name: true,
        type: true,
        contact: true,
        createdAt: true,
        events: {
          orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
          take: 50,
          select: { title: true, subject: true, eventDate: true, level: true },
        },
      },
    });
  });

  it('lists verified organizations by name with id, name and type only', async () => {
    prisma.organization.findMany.mockResolvedValue([]);
    await expect(repository.findVerified()).resolves.toEqual([]);
    expect(prisma.organization.findMany).toHaveBeenCalledWith({
      where: { status: 'verified' },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, type: true },
    });
  });
});
