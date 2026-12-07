import { z } from 'zod';
import { iinSchema, phoneSchema } from '../auth/auth.contracts.js';
import type {
  CreateAwardRequest,
  CreateEventRequest,
  UpdateAwardRequest,
} from './organization-awards.types.js';

export type {
  CreateAwardRequest,
  CreateEventRequest,
  OrganizationAward,
  OrganizationAwardsResponse,
  OrganizationEvent,
  OrganizationEventsResponse,
  UpdateAwardRequest,
} from './organization-awards.types.js';

// Request schemas for UC-2. The server validates with them; the plain types in
// organization-awards.types.ts are what the web client uses.

export const eventLevels = ['school', 'district', 'regional', 'national', 'international'] as const;
export const awardTypes = ['diploma', 'certificate'] as const;

export const createEventSchema = z.object({
  title: z.string().trim().min(1).max(255),
  // YYYY-MM-DD with a real day (no 2026-02-30).
  date: z.iso.date(),
  level: z.enum(eventLevels),
  subject: z.string().trim().min(1).max(100),
});

// SMALLINT column with CHECK (place > 0).
const placeSchema = z.number().int().positive().max(32767).nullable();
const documentNumberSchema = z.string().trim().min(1).max(100);

export const createAwardSchema = z.object({
  iin: iinSchema,
  fullName: z.string().trim().min(1).max(255),
  phone: phoneSchema,
  type: z.enum(awardTypes),
  place: placeSchema.default(null),
  documentNumber: documentNumberSchema,
});

export const eventIdParamsSchema = z.object({
  id: z.uuid(),
});

// UC-4 A1. strict(): an unknown field (iin, phone, fullName, type, status, ...) gives 422
// instead of being dropped silently.
export const updateAwardSchema = z
  .strictObject({
    place: placeSchema.optional(),
    documentNumber: documentNumberSchema.optional(),
    eventTitle: z.string().trim().min(1).max(255).optional(),
  })
  .refine(
    (body) =>
      body.place !== undefined ||
      body.documentNumber !== undefined ||
      body.eventTitle !== undefined,
    { message: 'At least one of place, documentNumber, eventTitle is required' },
  );

export const awardIdParamsSchema = z.object({
  id: z.uuid(),
});

/** The event body after validation: strings trimmed. */
export type CreateEventInput = z.output<typeof createEventSchema>;

/** The award body after validation: IIN and phone normalized, place filled in. */
export type CreateAwardInput = z.output<typeof createAwardSchema>;

export type EventIdParams = z.output<typeof eventIdParamsSchema>;

/** The PATCH body after validation: strings trimmed, absent fields stay undefined. */
export type UpdateAwardInput = z.output<typeof updateAwardSchema>;

export type AwardIdParams = z.output<typeof awardIdParamsSchema>;

// The plain request types must accept exactly what the schemas accept.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const eventRequestMatchesSchema: Same<CreateEventRequest, z.input<typeof createEventSchema>> = true;
const awardRequestMatchesSchema: Same<CreateAwardRequest, z.input<typeof createAwardSchema>> = true;
const updateRequestMatchesSchema: Same<
  UpdateAwardRequest,
  z.input<typeof updateAwardSchema>
> = true;
void eventRequestMatchesSchema;
void awardRequestMatchesSchema;
void updateRequestMatchesSchema;
