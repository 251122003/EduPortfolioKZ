import { z } from 'zod';
import { iinSchema, phoneSchema } from '../auth/auth.contracts.js';
import type {
  CreateChangeRequestRequest,
  ReviewChangeRequestRequest,
} from './change-requests.types.js';

export type {
  AdminChangeRequest,
  AdminChangeRequestsResponse,
  ChangeIinPayload,
  ChangeRequestDecisionName,
  ChangeRequestStatusName,
  ChangeRequestTypeName,
  CreateChangeRequestRequest,
  OrganizationChangeRequest,
  OrganizationChangeRequestsResponse,
  ReviewChangeRequestRequest,
} from './change-requests.types.js';

// Schemas of the change request endpoints (BE-26). The server validates with them; the plain types
// in change-requests.types.ts are what the web client uses. strictObject: an unknown field gives
// 422 instead of being dropped silently. `merge_duplicates` is not accepted (422).

const reasonSchema = z.string().trim().min(1).max(1000);

// The same participant fields and rules as POST /events/:id/awards (UC-2). The server also uses it
// to check the decrypted payload of a stored request.
export const changeIinPayloadSchema = z.strictObject({
  iin: iinSchema,
  fullName: z.string().trim().min(1).max(255),
  phone: phoneSchema,
});

export const createChangeRequestSchema = z.discriminatedUnion('type', [
  z.strictObject({
    awardId: z.uuid(),
    type: z.literal('revoke'),
    reason: reasonSchema,
  }),
  z.strictObject({
    awardId: z.uuid(),
    type: z.literal('change_iin'),
    reason: reasonSchema,
    payload: changeIinPayloadSchema,
  }),
]);

// UC-4 A3: a rejection needs a comment (the database CHECK cr_reject_needs_comment agrees).
export const reviewChangeRequestSchema = z
  .strictObject({
    decision: z.enum(['approve', 'reject']),
    comment: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((body) => body.decision !== 'reject' || body.comment !== undefined, {
    message: 'A comment is required to reject',
    path: ['comment'],
  });

export const changeRequestIdParamsSchema = z.object({
  id: z.uuid(),
});

/** The create body after validation: strings trimmed, IIN and phone normalized. */
export type CreateChangeRequestInput = z.output<typeof createChangeRequestSchema>;

/** The participant of a `change_iin` request after validation. */
export type ChangeIinInput = z.output<typeof changeIinPayloadSchema>;

export type ReviewChangeRequestInput = z.output<typeof reviewChangeRequestSchema>;

export type ChangeRequestIdParams = z.output<typeof changeRequestIdParamsSchema>;

// The plain request types must accept exactly what the schemas accept.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const createRequestMatchesSchema: Same<
  CreateChangeRequestRequest,
  z.input<typeof createChangeRequestSchema>
> = true;
const reviewRequestMatchesSchema: Same<
  ReviewChangeRequestRequest,
  z.input<typeof reviewChangeRequestSchema>
> = true;
void createRequestMatchesSchema;
void reviewRequestMatchesSchema;
