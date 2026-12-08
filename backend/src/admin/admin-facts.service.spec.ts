import { HttpException } from '@nestjs/common';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type { AdminFactRow, AdminFactsRepository } from './admin-facts.repository.js';
import { AdminFactsService } from './admin-facts.service.js';

const db = {} as DbClient;

function row(overrides: Partial<AdminFactRow> = {}): AdminFactRow {
  return {
    id: 'fact-1',
    textRu: 'Факт',
    textKk: 'Дерек',
    sourceName: 'UN',
    sourceUrl: 'https://un.org',
    theme: 'world',
    active: true,
    createdAt: new Date('2026-12-08T08:00:00.000Z'),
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

describe('AdminFactsService', () => {
  const repository = {
    listFacts: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn((work: (client: DbClient) => Promise<unknown>) => work(db)),
  };
  const service = new AdminFactsService(
    repository as unknown as AdminFactsRepository,
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists facts with ISO dates', async () => {
    repository.listFacts.mockResolvedValue([row()]);
    await expect(service.listFacts()).resolves.toEqual({
      facts: [{ ...row(), createdAt: '2026-12-08T08:00:00.000Z' }],
    });
  });

  it('creates an active fact by default and writes audit_log in the same transaction', async () => {
    repository.create.mockResolvedValue(row());
    const input = {
      textRu: 'Факт',
      textKk: 'Дерек',
      sourceName: 'UN',
      sourceUrl: 'https://un.org',
      theme: 'world' as const,
    };
    const created = await service.createFact('admin-1', input);
    expect(created.id).toBe('fact-1');
    expect(repository.create).toHaveBeenCalledWith({ ...input, active: true }, db);
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: 'admin-1',
        entity: 'fact',
        entityId: 'fact-1',
        action: 'create',
        after: { ...input, active: true },
      },
      db,
    );
  });

  it('updates only changed fields and audits before and after', async () => {
    repository.findById.mockResolvedValue(row());
    repository.update.mockResolvedValue(row({ active: false }));
    const updated = await service.updateFact('admin-1', 'fact-1', {
      active: false,
      theme: 'world', // unchanged
    });
    expect(updated.active).toBe(false);
    expect(repository.update).toHaveBeenCalledWith('fact-1', { active: false }, db);
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: 'admin-1',
        entity: 'fact',
        entityId: 'fact-1',
        action: 'update',
        before: { active: true },
        after: { active: false },
      },
      db,
    );
  });

  it('writes nothing when no field changes', async () => {
    repository.findById.mockResolvedValue(row());
    await expect(
      service.updateFact('admin-1', 'fact-1', { textRu: 'Факт' }),
    ).resolves.toMatchObject({
      id: 'fact-1',
    });
    expect(repository.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown fact', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(
      errorCode(service.updateFact('admin-1', 'nope', { active: false })),
    ).resolves.toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(audit.record).not.toHaveBeenCalled();
  });

  describe('deleteFact', () => {
    it('audits every field of the fact, then deletes it, in one transaction', async () => {
      const calls: string[] = [];
      repository.findById.mockResolvedValue(row({ active: false }));
      audit.record.mockImplementation(() => {
        calls.push('audit');
        return Promise.resolve();
      });
      repository.delete.mockImplementation(() => {
        calls.push('delete');
        return Promise.resolve(1);
      });

      await expect(service.deleteFact('admin-1', 'fact-1')).resolves.toBeUndefined();

      expect(transactions.run).toHaveBeenCalledTimes(1);
      expect(calls).toEqual(['audit', 'delete']);
      expect(repository.findById).toHaveBeenCalledWith('fact-1', db);
      expect(repository.delete).toHaveBeenCalledWith('fact-1', db);
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'admin-1',
          entity: 'fact',
          entityId: 'fact-1',
          action: 'delete',
          before: {
            id: 'fact-1',
            textRu: 'Факт',
            textKk: 'Дерек',
            sourceName: 'UN',
            sourceUrl: 'https://un.org',
            theme: 'world',
            active: false,
            createdAt: '2026-12-08T08:00:00.000Z',
          },
        },
        db,
      );
    });

    it('answers 404 for an unknown fact and writes nothing', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(errorCode(service.deleteFact('admin-1', 'nope'))).resolves.toEqual({
        status: 404,
        code: 'NOT_FOUND',
      });
      expect(audit.record).not.toHaveBeenCalled();
      expect(repository.delete).not.toHaveBeenCalled();
    });

    it('answers 404 when another request deleted the fact meanwhile', async () => {
      repository.findById.mockResolvedValue(row());
      repository.delete.mockResolvedValue(0);
      await expect(errorCode(service.deleteFact('admin-1', 'fact-1'))).resolves.toEqual({
        status: 404,
        code: 'NOT_FOUND',
      });
    });
  });
});
