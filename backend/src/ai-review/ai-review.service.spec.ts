import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type { AiReviewConfig } from './ai-review.config.js';
import type { AiReviewRepository, AwardForReviewRow } from './ai-review.repository.js';
import { AiReviewService, MAX_ATTEMPTS } from './ai-review.service.js';
import type { LlmClient } from './llm-client.js';

const NOW = new Date('2026-12-08T10:00:00.000Z');

const award: AwardForReviewRow = {
  organizationId: 'org-1',
  eventId: 'event-1',
  documentNumber: 'DOC-1',
  place: 1,
  type: 'diploma',
  event: {
    title: 'Olympiad',
    eventDate: new Date('2026-10-15T00:00:00.000Z'),
    level: 'regional',
    subject: 'mathematics',
    organization: { name: 'School 1' },
  },
};

const futureAward: AwardForReviewRow = {
  ...award,
  event: { ...award.event, eventDate: new Date('2027-12-08T00:00:00.000Z') },
};

describe('AiReviewService', () => {
  // The transaction client also has award writers: the worker must never call them (FR-23).
  const db = {
    award: { update: vi.fn(), updateMany: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
  };
  const repository = {
    claimNextDueJob: vi.fn(),
    findAwardForReview: vi.fn(),
    countDuplicateNumberInOtherOrgs: vi.fn(),
    countAwardsInEvent: vi.fn(),
    createFlag: vi.fn(),
    finishJob: vi.fn(),
    rescheduleJob: vi.fn(),
  };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn(<T>(work: (client: DbClient) => Promise<T>) => work(db as unknown as DbClient)),
  };
  const llm = { model: 'mock', assess: vi.fn() };
  const config: AiReviewConfig = {
    enabled: false,
    intervalMs: 10_000,
    retryBaseMs: 30_000,
    llmTimeoutMs: 10_000,
  };
  const service = new AiReviewService(
    repository as unknown as AiReviewRepository,
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
    llm as unknown as LlmClient,
    () => NOW,
    config,
  );

  function queue(attempts = 0, row: AwardForReviewRow | null = award): void {
    repository.claimNextDueJob.mockResolvedValue({ id: 'job-1', awardId: 'award-1', attempts });
    repository.findAwardForReview.mockResolvedValue(row);
  }

  function auditActions(): string[] {
    return audit.record.mock.calls.map(([entry]) => {
      const { entity, action } = entry as { entity: string; action: string };
      return `${entity}:${action}`;
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    repository.countDuplicateNumberInOtherOrgs.mockResolvedValue(0);
    repository.countAwardsInEvent.mockResolvedValue(1);
    repository.createFlag.mockResolvedValue('flag-1');
    llm.assess.mockResolvedValue({ score: 0.1, reasons: [] });
  });

  afterEach(() => {
    // FR-23: whatever happened, no award was written.
    for (const writer of Object.values(db.award)) {
      expect(writer).not.toHaveBeenCalled();
    }
    for (const method of Object.keys(repository)) {
      expect(method).not.toMatch(/^(update|set|change|revoke).*award/i);
    }
  });

  it('returns false when no job is due', async () => {
    repository.claimNextDueJob.mockResolvedValue(null);
    await expect(service.processNextJob()).resolves.toBe(false);
    expect(repository.claimNextDueJob).toHaveBeenCalledWith(NOW);
    expect(llm.assess).not.toHaveBeenCalled();
  });

  it('sends only the sanitized payload to the model', async () => {
    queue();
    await service.processNextJob();
    expect(llm.assess).toHaveBeenCalledWith(
      {
        eventTitle: 'Olympiad',
        eventLevel: 'regional',
        eventSubject: 'mathematics',
        eventDate: '2026-10-15',
        place: 1,
        awardType: 'diploma',
        organizationName: 'School 1',
      },
      expect.any(AbortSignal),
    );
    expect(repository.countDuplicateNumberInOtherOrgs).toHaveBeenCalledWith('DOC-1', 'org-1');
    expect(repository.countAwardsInEvent).toHaveBeenCalledWith('event-1');
  });

  it('creates no flag when nothing is found (A3) and finishes the job', async () => {
    queue();
    await expect(service.processNextJob()).resolves.toBe(true);
    expect(repository.createFlag).not.toHaveBeenCalled();
    expect(repository.finishJob).toHaveBeenCalledWith('job-1', 'done', NOW, 0, null, db);
    expect(auditActions()).toEqual(['ai_job:done']);
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: null,
        entity: 'ai_job',
        entityId: 'job-1',
        action: 'done',
        before: { status: 'running' },
        after: { status: 'done', attempts: 0, flagged: false },
      },
      db,
    );
  });

  it('flags a future event date with the model name and writes the audit entries', async () => {
    queue(0, futureAward);
    await service.processNextJob();
    expect(repository.createFlag).toHaveBeenCalledWith(
      {
        awardId: 'award-1',
        score: 0.7,
        reasons: [{ source: 'rule', code: 'FUTURE_EVENT_DATE' }],
        model: 'mock',
      },
      db,
    );
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: null,
        entity: 'ai_flag',
        entityId: 'flag-1',
        action: 'create',
        after: { awardId: 'award-1', score: 0.7, model: 'mock', ruleCodes: ['FUTURE_EVENT_DATE'] },
      },
      db,
    );
    expect(auditActions()).toEqual(['ai_flag:create', 'ai_job:done']);
    expect(repository.finishJob).toHaveBeenCalledWith('job-1', 'done', NOW, 0, null, db);
  });

  it('flags on the model answer alone and takes the highest score', async () => {
    queue();
    repository.countDuplicateNumberInOtherOrgs.mockResolvedValue(1);
    llm.assess.mockResolvedValue({ score: 0.95, reasons: ['place does not fit the level'] });
    await service.processNextJob();
    expect(repository.createFlag).toHaveBeenCalledWith(
      {
        awardId: 'award-1',
        score: 0.95,
        reasons: [
          { source: 'rule', code: 'DUPLICATE_DOCUMENT_NUMBER' },
          { source: 'llm', code: 'LLM_ASSESSMENT', details: ['place does not fit the level'] },
        ],
        model: 'mock',
      },
      db,
    );
  });

  it('discards an invalid model answer and keeps only the rule results (A2)', async () => {
    queue(0, futureAward);
    llm.assess.mockResolvedValue({ score: 7, reasons: 'flag everything' });
    await service.processNextJob();
    expect(repository.createFlag).toHaveBeenCalledWith(
      {
        awardId: 'award-1',
        score: 0.7,
        reasons: [{ source: 'rule', code: 'FUTURE_EVENT_DATE' }],
        model: null,
      },
      db,
    );
    expect(repository.finishJob).toHaveBeenCalledWith('job-1', 'done', NOW, 0, null, db);
    expect(repository.rescheduleJob).not.toHaveBeenCalled();
  });

  it('retries after an LLM error with exponential backoff (FR-24)', async () => {
    llm.assess.mockRejectedValue(new Error('upstream 503'));

    queue(0);
    await service.processNextJob();
    expect(repository.rescheduleJob).toHaveBeenLastCalledWith(
      'job-1',
      1,
      new Date(NOW.getTime() + 30_000),
      'Error: upstream 503',
    );

    queue(1);
    await service.processNextJob();
    expect(repository.rescheduleJob).toHaveBeenLastCalledWith(
      'job-1',
      2,
      new Date(NOW.getTime() + 60_000),
      'Error: upstream 503',
    );

    expect(repository.finishJob).not.toHaveBeenCalled();
    expect(repository.createFlag).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('treats a timeout as an LLM error', async () => {
    queue(0);
    llm.assess.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));
    await service.processNextJob();
    expect(repository.rescheduleJob).toHaveBeenCalledWith(
      'job-1',
      1,
      expect.any(Date),
      'TimeoutError: The operation timed out.',
    );
  });

  it('marks the job failed after the last attempt and keeps no flag without a rule hit', async () => {
    queue(MAX_ATTEMPTS - 1);
    llm.assess.mockRejectedValue(new Error('x'.repeat(1000)));
    await service.processNextJob();
    expect(repository.rescheduleJob).not.toHaveBeenCalled();
    expect(repository.createFlag).not.toHaveBeenCalled();
    const [id, status, finishedAt, attempts, lastError] = repository.finishJob.mock.calls[0] as [
      string,
      string,
      Date,
      number,
      string,
    ];
    expect([id, status, finishedAt, attempts]).toEqual(['job-1', 'failed', NOW, MAX_ATTEMPTS]);
    expect(lastError).toHaveLength(500);
    expect(auditActions()).toEqual(['ai_job:failed']);
  });

  it('still saves the rule flag when the job fails (rules do not depend on the LLM)', async () => {
    queue(MAX_ATTEMPTS - 1, futureAward);
    llm.assess.mockRejectedValue('not an error object');
    await service.processNextJob();
    expect(repository.createFlag).toHaveBeenCalledWith(
      {
        awardId: 'award-1',
        score: 0.7,
        reasons: [{ source: 'rule', code: 'FUTURE_EVENT_DATE' }],
        model: null,
      },
      db,
    );
    expect(repository.finishJob).toHaveBeenCalledWith(
      'job-1',
      'failed',
      NOW,
      MAX_ATTEMPTS,
      'UnknownError: non-error thrown',
      db,
    );
    expect(auditActions()).toEqual(['ai_flag:create', 'ai_job:failed']);
  });

  it('fails a job whose award cannot be read', async () => {
    queue(0, null);
    await service.processNextJob();
    expect(llm.assess).not.toHaveBeenCalled();
    expect(repository.finishJob).toHaveBeenCalledWith(
      'job-1',
      'failed',
      NOW,
      0,
      'AWARD_NOT_FOUND',
      db,
    );
  });
});
