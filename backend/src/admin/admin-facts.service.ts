import { Injectable } from '@nestjs/common';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { TransactionRunner } from '../prisma/transaction-runner.js';
import type {
  AdminFact,
  AdminFactsResponse,
  CreateFactInput,
  UpdateFactInput,
} from './admin-facts.contracts.js';
import { factNotFound } from './admin-facts.errors.js';
import {
  type AdminFactRow,
  AdminFactsRepository,
  type FactData,
} from './admin-facts.repository.js';

const FIELDS = ['textRu', 'textKk', 'sourceName', 'sourceUrl', 'theme', 'active'] as const;

// BE-34: the admin lists, adds and edits facts of the week. Every create and update
// writes audit_log in the same transaction (claude.md hard rule 5). Facts hold no personal data.
@Injectable()
export class AdminFactsService {
  constructor(
    private readonly repository: AdminFactsRepository,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  /** GET /admin/facts. */
  async listFacts(): Promise<AdminFactsResponse> {
    const rows = await this.repository.listFacts();
    return { facts: rows.map(toAdminFact) };
  }

  /** POST /admin/facts. A new fact is active unless the admin says otherwise. */
  async createFact(adminId: string, input: CreateFactInput): Promise<AdminFact> {
    const data: FactData = { ...input, active: input.active ?? true };
    const created = await this.transactions.run(async (db) => {
      const row = await this.repository.create(data, db);
      await this.audit.record(
        {
          actorId: adminId,
          entity: 'fact',
          entityId: row.id,
          action: 'create',
          after: { ...data },
        },
        db,
      );
      return row;
    });
    return toAdminFact(created);
  }

  /** PATCH /admin/facts/:id. 404 for an unknown id. The audit entry holds only changed fields. */
  async updateFact(adminId: string, factId: string, input: UpdateFactInput): Promise<AdminFact> {
    const updated = await this.transactions.run(async (db) => {
      const current = await this.repository.findById(factId, db);
      if (current === null) {
        throw factNotFound();
      }
      const before: Record<string, string | boolean> = {};
      const after: Record<string, string | boolean> = {};
      const changes: Partial<FactData> = {};
      for (const field of FIELDS) {
        const value = input[field];
        if (value !== undefined && value !== current[field]) {
          before[field] = current[field];
          after[field] = value;
          Object.assign(changes, { [field]: value });
        }
      }
      if (Object.keys(changes).length === 0) {
        return current;
      }
      const row = await this.repository.update(factId, changes, db);
      await this.audit.record(
        { actorId: adminId, entity: 'fact', entityId: factId, action: 'update', before, after },
        db,
      );
      return row;
    });
    return toAdminFact(updated);
  }

  /**
   * DELETE /admin/facts/:id. 404 for an unknown id. The audit entry keeps every field of the fact,
   * written in the same transaction before the row is deleted.
   */
  async deleteFact(adminId: string, factId: string): Promise<void> {
    await this.transactions.run(async (db) => {
      const current = await this.repository.findById(factId, db);
      if (current === null) {
        throw factNotFound();
      }
      await this.audit.record(
        {
          actorId: adminId,
          entity: 'fact',
          entityId: factId,
          action: 'delete',
          before: { ...toAdminFact(current) },
        },
        db,
      );
      // Another request deleted it meanwhile: the error rolls back the audit entry.
      if ((await this.repository.delete(factId, db)) === 0) {
        throw factNotFound();
      }
    });
  }
}

function toAdminFact(row: AdminFactRow): AdminFact {
  return {
    id: row.id,
    textRu: row.textRu,
    textKk: row.textKk,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
    theme: row.theme,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}
