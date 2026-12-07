import type { AiReviewPayload } from './ai-review.payload.js';
import type { LlmClient } from './llm-client.js';

/**
 * Default client: makes no network call and always gives the same low score,
 * so flags come only from the rule checks. Used until a real provider is added.
 */
export class MockLlmClient implements LlmClient {
  readonly model = 'mock';

  assess(_payload: AiReviewPayload, _signal: AbortSignal): Promise<unknown> {
    return Promise.resolve({ score: 0.1, reasons: [] });
  }
}
