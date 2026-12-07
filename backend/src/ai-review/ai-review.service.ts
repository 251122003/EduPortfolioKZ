import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../auth/clock.js';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { Prisma } from '../generated/prisma/client.js';
import { TransactionRunner } from '../prisma/transaction-runner.js';
import { AI_REVIEW_CONFIG, type AiReviewConfig } from './ai-review.config.js';
import { buildAiReviewPayload } from './ai-review.payload.js';
import { AiReviewRepository, type ClaimedJob } from './ai-review.repository.js';
import { type RuleHit, runRuleChecks } from './ai-review.rules.js';
import { LLM_FLAG_THRESHOLD, type LlmAnswer, parseLlmAnswer } from './llm-answer.js';
import { LLM_CLIENT, type LlmClient } from './llm-client.js';

/** After this many failed LLM calls the job becomes `failed` (FR-24). */
export const MAX_ATTEMPTS = 3;

const LAST_ERROR_MAX_LENGTH = 500;

type LlmResult = { ok: true; answer: LlmAnswer | null } | { ok: false; error: string };

function describeError(error: unknown): string {
  const text =
    error instanceof Error ? `${error.name}: ${error.message}` : 'UnknownError: non-error thrown';
  return text.slice(0, LAST_ERROR_MAX_LENGTH);
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

// Background AI review of awards (UC-5). It only creates ai_flags and updates ai_jobs:
// it never changes an award or its status (FR-23); the decision belongs to the Admin.
// Logs carry only the job id, attempt, outcome and rule codes: no payload, names or numbers.
@Injectable()
export class AiReviewService {
  private readonly logger = new Logger('AiReview');

  constructor(
    private readonly repository: AiReviewRepository,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(AI_REVIEW_CONFIG) private readonly config: AiReviewConfig,
  ) {}

  /** Processes one due job. Returns false when the queue has none. */
  async processNextJob(): Promise<boolean> {
    const job = await this.repository.claimNextDueJob(this.clock());
    if (job === null) {
      return false;
    }
    await this.processJob(job);
    return true;
  }

  private async processJob(job: ClaimedJob): Promise<void> {
    const award = await this.repository.findAwardForReview(job.awardId);
    if (award === null) {
      await this.finish(job, 'failed', job.attempts, 'AWARD_NOT_FOUND', [], null);
      return;
    }

    const payload = buildAiReviewPayload(award);
    const [duplicateInOtherOrgs, awardsInEvent] = await Promise.all([
      this.repository.countDuplicateNumberInOtherOrgs(award.documentNumber, award.organizationId),
      this.repository.countAwardsInEvent(award.eventId),
    ]);
    const hits = runRuleChecks({
      eventDate: award.event.eventDate,
      now: this.clock(),
      duplicateInOtherOrgs,
      awardsInEvent,
    });

    const result = await this.askLlm(payload);
    if (!result.ok) {
      const attempts = job.attempts + 1;
      if (attempts < MAX_ATTEMPTS) {
        const delay = this.config.retryBaseMs * 2 ** (attempts - 1);
        await this.repository.rescheduleJob(
          job.id,
          attempts,
          new Date(this.clock().getTime() + delay),
          result.error,
        );
        this.logger.warn(`job ${job.id}: LLM error, attempt ${attempts}, retry in ${delay} ms`);
        return;
      }
      // UC-5 A1: the award is unaffected; the rule checks do not depend on the LLM, so they are kept.
      await this.finish(job, 'failed', attempts, result.error, hits, null);
      return;
    }

    if (result.answer === null) {
      // UC-5 A2: the model output is discarded, only the rule results are saved.
      this.logger.warn(`job ${job.id}: invalid LLM output discarded`);
    }
    await this.finish(job, 'done', job.attempts, null, hits, result.answer);
  }

  private async askLlm(payload: ReturnType<typeof buildAiReviewPayload>): Promise<LlmResult> {
    try {
      const raw = await this.llm.assess(payload, AbortSignal.timeout(this.config.llmTimeoutMs));
      return { ok: true, answer: parseLlmAnswer(raw) };
    } catch (error: unknown) {
      this.logger.warn(`LLM call failed: ${errorName(error)}`);
      return { ok: false, error: describeError(error) };
    }
  }

  /**
   * Saves the flag (only when a rule fired or the model found an anomaly, UC-5 A3),
   * the final job status and their audit entries in one transaction.
   */
  private async finish(
    job: ClaimedJob,
    status: 'done' | 'failed',
    attempts: number,
    lastError: string | null,
    hits: RuleHit[],
    answer: LlmAnswer | null,
  ): Promise<void> {
    const llmAnomaly = answer !== null && answer.score >= LLM_FLAG_THRESHOLD;
    const flagged = hits.length > 0 || llmAnomaly;
    const ruleCodes = hits.map((hit) => hit.code);

    await this.transactions.run(async (db) => {
      if (flagged) {
        const reasons: Prisma.InputJsonObject[] = hits.map((hit) => ({
          source: 'rule',
          code: hit.code,
        }));
        if (llmAnomaly) {
          reasons.push({ source: 'llm', code: 'LLM_ASSESSMENT', details: answer.reasons });
        }
        const score = Math.max(...hits.map((hit) => hit.weight), llmAnomaly ? answer.score : 0);
        const model = answer === null ? null : this.llm.model;
        const flagId = await this.repository.createFlag(
          { awardId: job.awardId, score, reasons, model },
          db,
        );
        await this.audit.record(
          {
            actorId: null,
            entity: 'ai_flag',
            entityId: flagId,
            action: 'create',
            after: { awardId: job.awardId, score, model, ruleCodes },
          },
          db,
        );
      }
      await this.repository.finishJob(job.id, status, this.clock(), attempts, lastError, db);
      await this.audit.record(
        {
          actorId: null,
          entity: 'ai_job',
          entityId: job.id,
          action: status,
          before: { status: 'running' },
          after: { status, attempts, flagged },
        },
        db,
      );
    });

    const codes = ruleCodes.length > 0 ? ruleCodes.join(',') : 'none';
    this.logger.log(`job ${job.id}: ${status}, flagged=${flagged}, rules=${codes}`);
  }
}
