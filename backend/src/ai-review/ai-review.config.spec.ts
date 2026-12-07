import { loadAiReviewConfig } from './ai-review.config.js';

describe('loadAiReviewConfig', () => {
  it('uses the defaults for missing or empty values', () => {
    const defaults = {
      enabled: true,
      intervalMs: 10_000,
      retryBaseMs: 30_000,
      llmTimeoutMs: 10_000,
    };
    expect(loadAiReviewConfig({})).toEqual(defaults);
    expect(
      loadAiReviewConfig({
        AI_WORKER_ENABLED: '',
        AI_WORKER_INTERVAL_MS: ' ',
        AI_RETRY_BASE_MS: '',
        AI_LLM_TIMEOUT_MS: '',
      }),
    ).toEqual(defaults);
  });

  it('reads the values from the environment', () => {
    expect(
      loadAiReviewConfig({
        AI_WORKER_ENABLED: 'false',
        AI_WORKER_INTERVAL_MS: '2000',
        AI_RETRY_BASE_MS: '1000',
        AI_LLM_TIMEOUT_MS: '500',
      }),
    ).toEqual({ enabled: false, intervalMs: 2000, retryBaseMs: 1000, llmTimeoutMs: 500 });
  });

  it.each([
    { AI_WORKER_ENABLED: 'yes' },
    { AI_WORKER_INTERVAL_MS: '0' },
    { AI_WORKER_INTERVAL_MS: '10s' },
    { AI_RETRY_BASE_MS: '-5' },
    { AI_LLM_TIMEOUT_MS: '1.5' },
  ])('refuses %j', (env) => {
    expect(() => loadAiReviewConfig(env)).toThrow('Invalid AI worker settings');
  });
});
