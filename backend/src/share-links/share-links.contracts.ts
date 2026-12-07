import { z } from 'zod';
import type { CreateShareLinkRequest } from './share-links.types.js';

export type {
  CreateShareLinkRequest,
  ShareLinkCreatedResponse,
  ShareLinkStatusName,
  StudentShareLink,
  StudentShareLinksResponse,
  VerificationAward,
  VerificationResponse,
} from './share-links.types.js';

// Request schemas for UC-3. The server validates with them; the plain types in
// share-links.types.ts are what the web client uses.

export const DEFAULT_EXPIRES_IN_DAYS = 30;
export const MAX_EXPIRES_IN_DAYS = 365;
export const MAX_AWARDS_PER_LINK = 100;

export const createShareLinkSchema = z.object({
  awardIds: z
    .array(z.uuid())
    .min(1)
    .max(MAX_AWARDS_PER_LINK)
    // The same award twice is one award.
    .transform((ids) => [...new Set(ids)]),
  expiresInDays: z.number().int().min(1).max(MAX_EXPIRES_IN_DAYS).default(DEFAULT_EXPIRES_IN_DAYS),
});

export const shareLinkIdParamsSchema = z.object({
  id: z.uuid(),
});

// Any string is looked up by its hash; an unknown one gets 404. The length limit only
// stops absurd input before hashing.
export const verificationParamsSchema = z.object({
  token: z.string().min(1).max(128),
});

/** The create body after validation: ids without repeats, days filled in. */
export type CreateShareLinkInput = z.output<typeof createShareLinkSchema>;
export type ShareLinkIdParams = z.output<typeof shareLinkIdParamsSchema>;
export type VerificationParams = z.output<typeof verificationParamsSchema>;

// The plain request type must accept exactly what the schema accepts.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const createRequestMatchesSchema: Same<
  CreateShareLinkRequest,
  z.input<typeof createShareLinkSchema>
> = true;
void createRequestMatchesSchema;
