import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // E2E tests talk to a real database. Values come from backend/.env (shell variables win).
  const env = loadEnv(mode, process.cwd(), '');
  // BE-18: locally, DATABASE_URL_TEST points the tests at a separate database.
  // Without it (and in CI) they use DATABASE_URL.
  const databaseUrl = env.DATABASE_URL_TEST || env.DATABASE_URL;

  return {
    resolve: { tsconfigPaths: true },
    test: {
      globals: true,
      root: './',
      include: ['**/*.e2e-spec.ts'],
      // Very high rate limits: all requests come from one IP and must not get 429.
      // test/rate-limit.e2e-spec.ts lowers them to test the limit itself.
      env: {
        ...env,
        ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}),
        RATE_LIMIT_DEFAULT: '100000',
        RATE_LIMIT_STRICT: '100000',
        RATE_LIMIT_SMS: '100000',
        // No AI worker timer: it would take ai_jobs that other tests check.
        // test/ai-review.e2e-spec.ts calls AiReviewService itself.
        AI_WORKER_ENABLED: 'false',
      },
    },
  };
});
