import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CLOCK, systemClock } from '../auth/clock.js';
import { AI_REVIEW_CONFIG, loadAiReviewConfig } from './ai-review.config.js';
import { AiReviewRepository } from './ai-review.repository.js';
import { AiReviewScheduler } from './ai-review.scheduler.js';
import { AiReviewService } from './ai-review.service.js';
import { createLlmClient, LLM_CLIENT } from './llm-client.js';

// Background AI review of awards (UC-5, FR-21 – FR-24). AuthModule gives AuditLogRepository.
// Bad AI_* or LLM_PROVIDER values throw in the factories, so the app does not start with them.
@Module({
  imports: [AuthModule],
  providers: [
    AiReviewService,
    AiReviewScheduler,
    AiReviewRepository,
    { provide: CLOCK, useValue: systemClock },
    { provide: LLM_CLIENT, useFactory: () => createLlmClient() },
    { provide: AI_REVIEW_CONFIG, useFactory: () => loadAiReviewConfig() },
  ],
})
export class AiReviewModule {}
