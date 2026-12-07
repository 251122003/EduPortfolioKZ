import type { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';
import { AiReviewRepository } from './ai-review.repository.js';

describe('AiReviewRepository', () => {
  const prisma = {
    award: { findUnique: vi.fn(), count: vi.fn() },
    aiFlag: { create: vi.fn() },
    aiJob: { updateMany: vi.fn() },
    $queryRaw: vi.fn(),
  };
  const db = prisma as unknown as DbClient;
  const repository = new AiReviewRepository(prisma as unknown as PrismaService);
  const now = new Date('2026-12-08T10:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('claims one due queued job with SKIP LOCKED and marks it running', async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: 'job-1', award_id: 'award-1', attempts: 1 }]);
    await expect(repository.claimNextDueJob(now)).resolves.toEqual({
      id: 'job-1',
      awardId: 'award-1',
      attempts: 1,
    });
    const [strings, ...values] = prisma.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = strings.join('?');
    expect(sql).toContain("SET status = 'running'");
    expect(sql).toContain("status = 'queued' AND run_after <= ?");
    expect(sql).toContain('ORDER BY run_after, id');
    expect(sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(values).toEqual([now]);
  });

  it('returns null when no job is due', async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(repository.claimNextDueJob(now)).resolves.toBeNull();
  });

  it('reads the award without any student data', async () => {
    prisma.award.findUnique.mockResolvedValue(null);
    await expect(repository.findAwardForReview('award-1')).resolves.toBeNull();
    const args = prisma.award.findUnique.mock.calls[0][0] as { where: unknown; select: object };
    expect(args.where).toEqual({ id: 'award-1' });
    expect(Object.keys(args.select).sort()).toEqual(
      ['documentNumber', 'event', 'eventId', 'organizationId', 'place', 'type'].sort(),
    );
    expect(JSON.stringify(args.select)).not.toMatch(/student|iin|phone|fullName/i);
  });

  it('counts the same document number only in other organizations', async () => {
    prisma.award.count.mockResolvedValue(2);
    await expect(repository.countDuplicateNumberInOtherOrgs('DOC-1', 'org-1')).resolves.toBe(2);
    expect(prisma.award.count).toHaveBeenCalledWith({
      where: { documentNumber: 'DOC-1', organizationId: { not: 'org-1' } },
    });
  });

  it('counts the awards of an event', async () => {
    prisma.award.count.mockResolvedValue(7);
    await expect(repository.countAwardsInEvent('event-1')).resolves.toBe(7);
    expect(prisma.award.count).toHaveBeenCalledWith({ where: { eventId: 'event-1' } });
  });

  it('creates a flag', async () => {
    prisma.aiFlag.create.mockResolvedValue({ id: 'flag-1' });
    const data = { awardId: 'award-1', score: 0.7, reasons: [{ code: 'X' }], model: null };
    await expect(repository.createFlag(data, db)).resolves.toBe('flag-1');
    expect(prisma.aiFlag.create).toHaveBeenCalledWith({ data, select: { id: true } });
  });

  it('finishes and reschedules only a running job', async () => {
    await repository.finishJob('job-1', 'failed', now, 3, 'Error: boom', db);
    expect(prisma.aiJob.updateMany).toHaveBeenCalledWith({
      where: { id: 'job-1', status: 'running' },
      data: { status: 'failed', finishedAt: now, attempts: 3, lastError: 'Error: boom' },
    });
    await repository.rescheduleJob('job-1', 1, now, 'Error: boom');
    expect(prisma.aiJob.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'job-1', status: 'running' },
      data: { status: 'queued', attempts: 1, runAfter: now, lastError: 'Error: boom' },
    });
  });

  it('has no method that writes awards (FR-23)', () => {
    const methods = Object.getOwnPropertyNames(AiReviewRepository.prototype);
    expect(methods.filter((name) => /award/i.test(name) && !/^(find|count)/.test(name))).toEqual(
      [],
    );
  });
});
