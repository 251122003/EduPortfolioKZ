import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { OrganizationAwardsRepository } from './organization-awards.repository.js';

const newAward = {
  organizationId: 'org-1',
  eventId: 'event-1',
  studentId: 'student-1',
  type: 'diploma' as const,
  place: 1,
  documentNumber: 'DOC-1',
  createdBy: 'user-1',
};

describe('OrganizationAwardsRepository', () => {
  const prisma = {
    user: { findUnique: vi.fn() },
    event: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    award: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    aiJob: { create: vi.fn() },
  };
  const repository = new OrganizationAwardsRepository(
    prisma as unknown as PrismaService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('finds the organization of a staff user', async () => {
    prisma.user.findUnique.mockResolvedValue({
      organization: { id: 'org-1', status: 'verified' },
    });
    await expect(repository.findOrganizationOfUser('user-1')).resolves.toEqual({
      id: 'org-1',
      status: 'verified',
    });
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      repository.findOrganizationOfUser('user-1'),
    ).resolves.toBeNull();
  });

  it('looks for an event only inside the own organization', async () => {
    prisma.event.findFirst.mockResolvedValue(null);
    await expect(
      repository.findOwnEvent('org-1', 'event-1'),
    ).resolves.toBeNull();
    expect(prisma.event.findFirst).toHaveBeenCalledWith({
      where: { id: 'event-1', organizationId: 'org-1' },
      select: { id: true },
    });
  });

  it('checks the document number inside one organization', async () => {
    prisma.award.findUnique.mockResolvedValue({ id: 'award-1' });
    await expect(
      repository.documentNumberExists('org-1', 'DOC-1'),
    ).resolves.toBe(true);
    expect(prisma.award.findUnique).toHaveBeenCalledWith({
      where: {
        organizationId_documentNumber: {
          organizationId: 'org-1',
          documentNumber: 'DOC-1',
        },
      },
      select: { id: true },
    });
  });

  it('returns null when the unique index rejects the document number', async () => {
    prisma.award.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(repository.createAward(newAward)).resolves.toBeNull();
  });

  it('passes other database errors on', async () => {
    const error = new Error('connection lost');
    prisma.award.create.mockRejectedValue(error);
    await expect(repository.createAward(newAward)).rejects.toBe(error);
  });

  it('selects only the student name, never IIN, phone or hashes', async () => {
    prisma.award.findMany.mockResolvedValue([]);
    await repository.listAwards('org-1');
    const [args] = prisma.award.findMany.mock.calls[0] as [
      { where: unknown; select: { student: unknown } },
    ];
    expect(args.where).toEqual({ organizationId: 'org-1' });
    expect(args.select.student).toEqual({ select: { fullName: true } });
  });

  it('lists events of one organization, newest date first', async () => {
    prisma.event.findMany.mockResolvedValue([]);
    await repository.listEvents('org-1');
    expect(prisma.event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-1' },
        orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('queues an AI review job for the award', async () => {
    await repository.queueAiJob('award-1');
    expect(prisma.aiJob.create).toHaveBeenCalledWith({
      data: { awardId: 'award-1' },
    });
  });
});
