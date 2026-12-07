import type { AiReviewPayload } from './ai-review.payload.js';
import { MockLlmClient } from './mock-llm-client.js';

// The LLM API is outside the system. It receives only the sanitized payload (FR-22).
// The answer is unknown data: the worker validates it with parseLlmAnswer (UC-5 A2).
export interface LlmClient {
  /** Stored in ai_flags.model when the answer is used. */
  readonly model: string;
  /** Throws on an API error; the signal aborts the call after the timeout (UC-5 A1). */
  assess(payload: AiReviewPayload, signal: AbortSignal): Promise<unknown>;
}

export const LLM_CLIENT = Symbol('LLM_CLIENT');

/**
 * Picks the client from LLM_PROVIDER. Only "mock" exists for now; LLM_API_KEY and LLM_MODEL
 * are reserved for a real provider.
 */
export function createLlmClient(env: NodeJS.ProcessEnv = process.env): LlmClient {
  const provider = env.LLM_PROVIDER?.trim() || 'mock';
  if (provider !== 'mock') {
    throw new Error(`LLM_PROVIDER "${provider}" is not supported yet`);
  }
  return new MockLlmClient();
}
