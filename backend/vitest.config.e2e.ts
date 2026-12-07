import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // E2E tests talk to the real database, so they need DATABASE_URL from backend/.env.
    // Very high rate limits: all requests come from one IP and must not get 429.
    // test/rate-limit.e2e-spec.ts lowers them to test the limit itself.
    env: {
      ...loadEnv(mode, process.cwd(), ''),
      RATE_LIMIT_DEFAULT: '100000',
      RATE_LIMIT_STRICT: '100000',
      RATE_LIMIT_SMS: '100000',
      // No AI worker timer: it would take ai_jobs that other tests check.
      // test/ai-review.e2e-spec.ts calls AiReviewService itself.
      AI_WORKER_ENABLED: 'false',
    },
  },
}));
