import { HttpException } from '@nestjs/common';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type { AdminAiFlagRow, AdminAiFlagsRepository } from './admin-ai-flags.repository.js';
import { AdminAiFlagsService } from './admin-ai-flags.service.js';

const db = {} as DbClient;

/** Stand-in for Prisma.Decimal: the service only calls toNumber(). */
function decimal(value: number): Prisma.Decimal {
  return { toNumber: () => value } as unknown as Prisma.Decimal;
}

function row(overrides: Partial<AdminAiFlagRow> = {}): AdminAiFlagRow {
  return {
    id: 'flag-1',
    score: decimal(0.7),
    reasons: [{ source: 'rule', code: 'FUTURE_EVENT_DATE' }],
    model: null,
    status: 'open',
    createdAt: new Date('2026-12-05T08:30:00.000Z'),
    award: {
      documentNumber: 'DOC-1',
      type: 'diploma',
      place: 1,
      status: 'active',
      event: {
        title: 'City olympiad',
        eventDate: new Date('2027-03-01T00:00:00.000Z'),
        level: 'regional',
        organization: { name: 'Demo School' },
      },
    },
    ...overrides,
  };
}

async function errorCode(promise: Promise<unknown>): Promise<{ status: number; code: unknown }> {
  const error = await promise.then(
    () => {
      throw new Error('Expected the call to fail');
    },
    (e: unknown) => e,
  );
  if (!(error instanceof HttpException)) {
    throw error;
  }
  const body = error.getResponse() as { code?: unknown };
  return { status: error.getStatus(), code: body.code };
}

describe('AdminAiFlagsService', () => {
  const repository = {
    listFlags: vi.fn(),
    findById: vi.fn(),
    reviewIfOpen: vi.fn(),
  };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn((work: (client: DbClient) => Promise<unknown>) => work(db)),
  };
  const service = new AdminAiFlagsService(
    repository as unknown as AdminAiFlagsRepository,
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.findById.mockResolvedValue(row());
    repository.reviewIfOpen.mockResolvedValue(true);
  });

  it('lists flags with a number score, a YYYY-MM-DD date and the award data', async () => {
    repository.listFlags.mockResolvedValue([row()]);
    await expect(service.listFlags()).resolves.toEqual({
      flags: [
        {
          id: 'flag-1',
          score: 0.7,
          reasons: [{ source: 'rule', code: 'FUTURE_EVENT_DATE' }],
          model: null,
          status: 'open',
          createdAt: '2026-12-05T08:30:00.000Z',
          award: {
            documentNumber: 'DOC-1',
            type: 'diploma',
            place: 1,
            status: 'active',
            event: { title: 'City olympiad', date: '2027-03-01', level: 'regional' },
            organization: { name: 'Demo School' },
          },
        },
      ],
    });
  });

  it('keeps known reasons, the model details, and drops unknown items', async () => {
    repository.listFlags.mockResolvedValue([
      row({
        model: 'mock',
        reasons: [
          { source: 'rule', code: 'DUPLICATE_DOCUMENT_NUMBER' },
          { source: 'rule', code: 'SOMETHING_NEW' },
          'broken',
          { source: 'llm', code: 'LLM_ASSESSMENT', details: ['place looks odd'] },
        ],
      }),
      row({ id: 'flag-2', reasons: { not: 'an array' } }),
    ]);
    const { flags } = await service.listFlags();
    expect(flags[0]?.reasons).toEqual([
      { source: 'rule', code: 'DUPLICATE_DOCUMENT_NUMBER' },
      { source: 'llm', code: 'LLM_ASSESSMENT', details: ['place looks odd'] },
    ]);
    expect(flags[0]?.model).toBe('mock');
    expect(flags[1]?.reasons).toEqual([]);
  });

  it.each(['confirmed', 'dismissed'] as const)(
    'sets %s on an open flag, writes the audit entry and returns the flag',
    async (status) => {
      const result = await service.updateStatus('admin-1', 'flag-1', status);
      expect(result.status).toBe(status);
      expect(result.award.status).toBe('active');
      expect(repository.reviewIfOpen).toHaveBeenCalledWith('flag-1', status, 'admin-1', db);
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'admin-1',
          entity: 'ai_flag',
          entityId: 'flag-1',
          action: 'status_change',
          before: { status: 'open' },
          after: { status },
        },
        db,
      );
    },
  );

  it('answers 404 for an unknown flag', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(errorCode(service.updateStatus('admin-1', 'flag-x', 'confirmed'))).resolves.toEqual(
      { status: 404, code: 'NOT_FOUND' },
    );
    expect(repository.reviewIfOpen).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each(['confirmed', 'dismissed'] as const)(
    'answers 409 when the flag is already %s',
    async (current) => {
      repository.findById.mockResolvedValue(row({ status: current }));
      await expect(
        errorCode(service.updateStatus('admin-1', 'flag-1', 'dismissed')),
      ).resolves.toEqual({ status: 409, code: 'AI_FLAG_STATUS_CONFLICT' });
      expect(repository.reviewIfOpen).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    },
  );

  it('answers 409 when a parallel request reviewed the flag first', async () => {
    repository.reviewIfOpen.mockResolvedValue(false);
    await expect(errorCode(service.updateStatus('admin-1', 'flag-1', 'confirmed'))).resolves.toEqual(
      { status: 409, code: 'AI_FLAG_STATUS_CONFLICT' },
    );
    expect(audit.record).not.toHaveBeenCalled();
  });
});
