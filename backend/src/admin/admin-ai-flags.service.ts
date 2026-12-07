import { Injectable } from '@nestjs/common';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { TransactionRunner } from '../prisma/transaction-runner.js';
import {
  type AdminAiFlag,
  type AdminAiFlagsResponse,
  type AiFlagDecisionName,
  type AiFlagReason,
  aiFlagReasonSchema,
} from './admin-ai-flags.contracts.js';
import { aiFlagNotFound, aiFlagStatusConflict } from './admin-ai-flags.errors.js';
import { type AdminAiFlagRow, AdminAiFlagsRepository } from './admin-ai-flags.repository.js';

// BE-28 (UC-5 step 4): the admin lists AI flags and confirms or dismisses an open one.
// The award is never changed here (FR-23): a decision about the award is a separate human action.
@Injectable()
export class AdminAiFlagsService {
  constructor(
    private readonly repository: AdminAiFlagsRepository,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  /** GET /admin/ai-flags. */
  async listFlags(): Promise<AdminAiFlagsResponse> {
    const rows = await this.repository.listFlags();
    return { flags: rows.map(toAdminAiFlag) };
  }

  /**
   * PATCH /admin/ai-flags/:id. Only `open` -> `confirmed` or `dismissed`:
   * 404 for an unknown id, 409 when the flag is already reviewed or a parallel request was first.
   */
  async updateStatus(
    adminId: string,
    flagId: string,
    status: AiFlagDecisionName,
  ): Promise<AdminAiFlag> {
    const updated = await this.transactions.run(async (db) => {
      const flag = await this.repository.findById(flagId, db);
      if (flag === null) {
        throw aiFlagNotFound();
      }
      if (flag.status !== 'open') {
        throw aiFlagStatusConflict();
      }
      // A parallel request may have reviewed the flag after the read above.
      if (!(await this.repository.reviewIfOpen(flagId, status, adminId, db))) {
        throw aiFlagStatusConflict();
      }
      await this.audit.record(
        {
          actorId: adminId,
          entity: 'ai_flag',
          entityId: flagId,
          action: 'status_change',
          before: { status: 'open' },
          after: { status },
        },
        db,
      );
      return { ...flag, status };
    });
    return toAdminAiFlag(updated);
  }
}

/** Keeps only the reason items of a known shape, so the client never gets an unexpected one. */
function toReasons(value: unknown): AiFlagReason[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const reasons: AiFlagReason[] = [];
  for (const item of value) {
    const parsed = aiFlagReasonSchema.safeParse(item);
    if (parsed.success) {
      reasons.push(parsed.data);
    }
  }
  return reasons;
}

function toAdminAiFlag(row: AdminAiFlagRow): AdminAiFlag {
  return {
    id: row.id,
    score: row.score.toNumber(),
    reasons: toReasons(row.reasons),
    model: row.model,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    award: {
      documentNumber: row.award.documentNumber,
      type: row.award.type,
      place: row.award.place,
      status: row.award.status,
      event: {
        title: row.award.event.title,
        date: row.award.event.eventDate.toISOString().slice(0, 10),
        level: row.award.event.level,
      },
      organization: { name: row.award.event.organization.name },
    },
  };
}
