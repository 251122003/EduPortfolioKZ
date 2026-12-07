import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { AI_REVIEW_CONFIG, type AiReviewConfig } from './ai-review.config.js';
import { AiReviewService } from './ai-review.service.js';

/** Upper bound per tick, so one tick never runs for too long. */
export const MAX_JOBS_PER_TICK = 20;

// Runs the AI worker inside the API process on a timer (Render runs one service).
// Disabled with AI_WORKER_ENABLED=false (the e2e tests call AiReviewService themselves).
@Injectable()
export class AiReviewScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('AiReviewScheduler');
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    private readonly service: AiReviewService,
    @Inject(AI_REVIEW_CONFIG) private readonly config: AiReviewConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.enabled) {
      return;
    }
    this.timer = setInterval(() => void this.tick(), this.config.intervalMs);
    this.logger.log(`AI worker started, every ${this.config.intervalMs} ms`);
  }

  onModuleDestroy(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Processes due jobs one by one; a tick that is still running is not started again. */
  async tick(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    try {
      for (let i = 0; i < MAX_JOBS_PER_TICK; i += 1) {
        if (!(await this.service.processNextJob())) {
          break;
        }
      }
    } catch (error: unknown) {
      this.logger.error(
        `AI worker tick failed: ${error instanceof Error ? error.name : 'Unknown'}`,
      );
    } finally {
      this.busy = false;
    }
  }
}
