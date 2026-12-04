import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

// Per-IP request limits (BE-15, NFR-7). One window of 60 s for every limit.
export const RATE_LIMIT_TTL_MS = 60_000;

const limitSchema = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const rateLimitsSchema = z.object({
  // Every route, including the public verification page /api/v/:token.
  RATE_LIMIT_DEFAULT: limitSchema(60),
  // Login and SMS code check: brute force of a password or a code.
  RATE_LIMIT_STRICT: limitSchema(10),
  // Registration and resend: every request sends a paid SMS.
  RATE_LIMIT_SMS: limitSchema(5),
});

export interface RateLimits {
  default: number;
  strict: number;
  sms: number;
}

/** Reads the limits (requests per window per IP) from the environment. Throws on a bad value. */
export function loadRateLimits(env: NodeJS.ProcessEnv = process.env): RateLimits {
  const parsed = rateLimitsSchema.safeParse({
    RATE_LIMIT_DEFAULT: env.RATE_LIMIT_DEFAULT || undefined,
    RATE_LIMIT_STRICT: env.RATE_LIMIT_STRICT || undefined,
    RATE_LIMIT_SMS: env.RATE_LIMIT_SMS || undefined,
  });
  if (!parsed.success) {
    throw new Error('RATE_LIMIT_* must be positive integers in backend/.env');
  }
  return {
    default: parsed.data.RATE_LIMIT_DEFAULT,
    strict: parsed.data.RATE_LIMIT_STRICT,
    sms: parsed.data.RATE_LIMIT_SMS,
  };
}

// The limit is read on every request (not once at import), so tests can change it with vi.stubEnv.
/** 10 requests per minute per IP: login, OTP check and, later, GET /v/:token (NFR-7). */
export function StrictRateLimit(): MethodDecorator & ClassDecorator {
  return Throttle({ default: { ttl: RATE_LIMIT_TTL_MS, limit: () => loadRateLimits().strict } });
}

/** 5 requests per minute per IP: endpoints that send an SMS. */
export function SmsRateLimit(): MethodDecorator & ClassDecorator {
  return Throttle({ default: { ttl: RATE_LIMIT_TTL_MS, limit: () => loadRateLimits().sms } });
}
