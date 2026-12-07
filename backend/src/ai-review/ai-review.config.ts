import { z } from 'zod';

// Settings of the AI review worker (UC-5), read once at startup from backend/.env.
export interface AiReviewConfig {
  /** false: no timer is started (e2e tests call the service themselves). */
  enabled: boolean;
  /** How often the worker looks for due jobs. */
  intervalMs: number;
  /** First retry delay after an LLM error; doubles with every attempt (FR-24). */
  retryBaseMs: number;
  /** An LLM call that takes longer counts as an error (UC-5 A1). */
  llmTimeoutMs: number;
}

export const AI_REVIEW_CONFIG = Symbol('AI_REVIEW_CONFIG');

const milliseconds = (fallback: number): z.ZodType<number> =>
  z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === undefined || value === '' ? String(fallback) : value))
    .pipe(z.string().regex(/^\d+$/))
    .transform(Number)
    .pipe(z.number().int().min(1).max(86_400_000));

const envSchema = z.object({
  AI_WORKER_ENABLED: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === undefined || value === '' ? 'true' : value))
    .pipe(z.enum(['true', 'false'])),
  AI_WORKER_INTERVAL_MS: milliseconds(10_000),
  AI_RETRY_BASE_MS: milliseconds(30_000),
  AI_LLM_TIMEOUT_MS: milliseconds(10_000),
});

/** Throws on a bad value, so the app does not start with it. */
export function loadAiReviewConfig(env: NodeJS.ProcessEnv = process.env): AiReviewConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid AI worker settings: ${fields}`);
  }
  return {
    enabled: parsed.data.AI_WORKER_ENABLED === 'true',
    intervalMs: parsed.data.AI_WORKER_INTERVAL_MS,
    retryBaseMs: parsed.data.AI_RETRY_BASE_MS,
    llmTimeoutMs: parsed.data.AI_LLM_TIMEOUT_MS,
  };
}
