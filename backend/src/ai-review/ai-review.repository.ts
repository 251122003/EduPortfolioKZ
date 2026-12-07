import { Injectable } from '@nestjs/common';
import type { AwardType, EventLevel, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

/** A job taken by this worker: its status is already `running`. */
export interface ClaimedJob {
  id: string;
  awardId: string;
  attempts: number;
}

/** What the worker reads about an award: no student data at all (FR-22). */
export interface AwardForReviewRow {
  organizationId: string;
  eventId: string;
  documentNumber: string;
  place: number | null;
  type: AwardType;
  event: {
    title: string;
    eventDate: Date;
    level: EventLevel;
    subject: string;
    organization: { name: string };
  };
}

export interface NewAiFlag {
  awardId: string;
  score: number;
  reasons: Prisma.InputJsonArray;
  model: string | null;
}

// ai_jobs and ai_flags for the AI worker (UC-5). It reads awards but has no method that
// writes them: the worker can never change an award or its status (FR-23).
@Injectable()
export class AiReviewRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Takes the oldest due queued job and marks it `running` in one statement.
   * SKIP LOCKED lets parallel ticks or instances take different jobs instead of the same one.
   */
  async claimNextDueJob(now: Date): Promise<ClaimedJob | null> {
    const rows = await this.prisma.$queryRaw<{ id: string; award_id: string; attempts: number }[]>`
      UPDATE ai_jobs SET status = 'running'
      WHERE id = (
        SELECT id FROM ai_jobs
        WHERE status = 'queued' AND run_after <= ${now}
        ORDER BY run_after, id
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, award_id, attempts`;
    const row = rows[0];
    return row === undefined ? null : { id: row.id, awardId: row.award_id, attempts: row.attempts };
  }

  findAwardForReview(awardId: string): Promise<AwardForReviewRow | null> {
    return this.prisma.award.findUnique({
      where: { id: awardId },
      select: {
        organizationId: true,
        eventId: true,
        documentNumber: true,
        place: true,
        type: true,
        event: {
          select: {
            title: true,
            eventDate: true,
            level: true,
            subject: true,
            organization: { select: { name: true } },
          },
        },
      },
    });
  }

  countDuplicateNumberInOtherOrgs(documentNumber: string, organizationId: string): Promise<number> {
    return this.prisma.award.count({
      where: { documentNumber, organizationId: { not: organizationId } },
    });
  }

  countAwardsInEvent(eventId: string): Promise<number> {
    return this.prisma.award.count({ where: { eventId } });
  }

  async createFlag(data: NewAiFlag, db: DbClient = this.prisma): Promise<string> {
    const flag = await db.aiFlag.create({ data, select: { id: true } });
    return flag.id;
  }

  /** Final status of a job taken by this worker. */
  async finishJob(
    id: string,
    status: 'done' | 'failed',
    finishedAt: Date,
    attempts: number,
    lastError: string | null,
    db: DbClient = this.prisma,
  ): Promise<void> {
    await db.aiJob.updateMany({
      where: { id, status: 'running' },
      data: { status, finishedAt, attempts, lastError },
    });
  }

  /** Puts the job back in the queue for a later retry (FR-24). */
  async rescheduleJob(
    id: string,
    attempts: number,
    runAfter: Date,
    lastError: string,
  ): Promise<void> {
    await this.prisma.aiJob.updateMany({
      where: { id, status: 'running' },
      data: { status: 'queued', attempts, runAfter, lastError },
    });
  }
}
