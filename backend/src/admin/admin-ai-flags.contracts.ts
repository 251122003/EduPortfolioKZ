import { z } from 'zod';
import type { UpdateAiFlagStatusRequest } from './admin-ai-flags.types.js';

export type {
  AdminAiFlag,
  AdminAiFlagsResponse,
  AiFlagDecisionName,
  AiFlagReason,
  AiFlagStatusName,
  AiRuleCodeName,
  UpdateAiFlagStatusRequest,
} from './admin-ai-flags.types.js';

// Schemas of the admin AI flag endpoints (BE-28). The server validates requests with them
// and narrows the stored `ai_flags.reasons` JSON; the web client uses the plain types.

export const aiFlagIdParamsSchema = z.object({
  id: z.uuid(),
});

// `open` is not a decision: a flag never goes back to `open`.
export const updateAiFlagStatusSchema = z.object({
  status: z.enum(['confirmed', 'dismissed']),
});

/** One item of `ai_flags.reasons` as the AI worker writes it (ai-review.service.ts). */
export const aiFlagReasonSchema = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('rule'),
    code: z.enum(['DUPLICATE_DOCUMENT_NUMBER', 'MANY_AWARDS_FOR_EVENT', 'FUTURE_EVENT_DATE']),
  }),
  z.object({
    source: z.literal('llm'),
    code: z.literal('LLM_ASSESSMENT'),
    details: z.array(z.string()),
  }),
]);

export type AiFlagIdParams = z.output<typeof aiFlagIdParamsSchema>;

export type UpdateAiFlagStatusInput = z.output<typeof updateAiFlagStatusSchema>;

// The plain request type must accept exactly what the schema accepts.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const statusRequestMatchesSchema: Same<
  UpdateAiFlagStatusRequest,
  z.input<typeof updateAiFlagStatusSchema>
> = true;
void statusRequestMatchesSchema;
