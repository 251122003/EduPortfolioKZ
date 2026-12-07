import type { PrismaService } from '../prisma/prisma.service.js';
import { ShareLinksRepository } from './share-links.repository.js';

describe('ShareLinksRepository', () => {
  const prisma = {
    student: { findUnique: vi.fn() },
    award: { findMany: vi.fn() },
    shareLink: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  };
  const repository = new ShareLinksRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('finds the student of a user', async () => {
    prisma.student.findUnique.mockResolvedValue({ id: 'student-1' });
    await expect(repository.findStudentIdByUserId('user-1')).resolves.toBe('student-1');
    prisma.student.findUnique.mockResolvedValue(null);
    await expect(repository.findStudentIdByUserId('user-1')).resolves.toBeNull();
  });

  it('reads only the consent time and the encrypted IIN for the guardian check', async () => {
    const row = { guardianConsentAt: null, iinEncrypted: new Uint8Array([1]) };
    prisma.student.findUnique.mockResolvedValue(row);
    await expect(repository.findGuardianConsent('student-1')).resolves.toBe(row);
    expect(prisma.student.findUnique).toHaveBeenCalledWith({
      where: { id: 'student-1' },
      select: { guardianConsentAt: true, iinEncrypted: true },
    });
  });

  it('accepts only own awards that are not revoked', async () => {
    prisma.award.findMany.mockResolvedValue([{ id: 'a' }]);
    await expect(repository.findShareableAwardIds('student-1', ['a', 'b'])).resolves.toEqual(['a']);
    expect(prisma.award.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['a', 'b'] }, studentId: 'student-1', status: { not: 'revoked' } },
      select: { id: true },
    });
  });

  it('creates the link with its awards in one insert', async () => {
    const expiresAt = new Date('2026-12-14');
    await repository.createLink({
      studentId: 'student-1',
      tokenHash: 'h'.repeat(64),
      expiresAt,
      awardIds: ['a', 'b'],
    });
    expect(prisma.shareLink.create).toHaveBeenCalledWith({
      data: {
        studentId: 'student-1',
        tokenHash: 'h'.repeat(64),
        expiresAt,
        awards: { create: [{ awardId: 'a' }, { awardId: 'b' }] },
      },
      select: { id: true, expiresAt: true },
    });
  });

  it('looks for a link only among the student own links', async () => {
    await repository.findOwnLink('student-1', 'link-1');
    expect(prisma.shareLink.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'link-1', studentId: 'student-1' } }),
    );
  });

  it('lists the student links, newest first, without the token hash', async () => {
    prisma.shareLink.findMany.mockResolvedValue([]);
    await repository.listLinks('student-1');
    const [args] = prisma.shareLink.findMany.mock.calls[0] as [
      { where: unknown; select: Record<string, unknown> },
    ];
    expect(args.where).toEqual({ studentId: 'student-1' });
    expect(args.select).not.toHaveProperty('tokenHash');
  });

  it('revokes only a link that is not revoked yet', async () => {
    const now = new Date();
    prisma.shareLink.updateMany.mockResolvedValue({ count: 1 });
    await expect(repository.revoke('link-1', now)).resolves.toBe(true);
    expect(prisma.shareLink.updateMany).toHaveBeenCalledWith({
      where: { id: 'link-1', revokedAt: null },
      data: { revokedAt: now },
    });
    prisma.shareLink.updateMany.mockResolvedValue({ count: 0 });
    await expect(repository.revoke('link-1', now)).resolves.toBe(false);
  });

  it('finds the public page by token hash and never selects IIN or phone', async () => {
    await repository.findByTokenHash('h'.repeat(64));
    const [args] = prisma.shareLink.findUnique.mock.calls[0] as [
      { where: unknown; select: { student: unknown } },
    ];
    expect(args.where).toEqual({ tokenHash: 'h'.repeat(64) });
    expect(args.select.student).toEqual({ select: { fullName: true } });
    const raw = JSON.stringify(args);
    expect(raw).not.toMatch(/iin|phone/i);
  });
});
