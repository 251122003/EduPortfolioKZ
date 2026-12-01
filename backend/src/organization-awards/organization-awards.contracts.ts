import { z } from 'zod';
import { iinSchema, phoneSchema } from '../auth/auth.contracts.js';
import type {
  CreateAwardRequest,
  CreateEventRequest,
} from './organization-awards.types.js';

export type {
  CreateAwardRequest,
  CreateEventRequest,
  OrganizationAward,
  OrganizationAwardsResponse,
  OrganizationEvent,
  OrganizationEventsResponse,
} from './organization-awards.types.js';

// Request schemas for UC-2. The server validates with them; the plain types in
// organization-awards.types.ts are what the web client uses.

export const eventLevels = [
  'school',
  'district',
  'regional',
  'national',
  'international',
] as const;
export const awardTypes = ['diploma', 'certificate'] as const;

export const createEventSchema = z.object({
  title: z.string().trim().min(1).max(255),
  // YYYY-MM-DD with a real day (no 2026-02-30).
  date: z.iso.date(),
  level: z.enum(eventLevels),
  subject: z.string().trim().min(1).max(100),
});

export const createAwardSchema = z.object({
  iin: iinSchema,
  fullName: z.string().trim().min(1).max(255),
  phone: phoneSchema,
  type: z.enum(awardTypes),
  // SMALLINT column with CHECK (place > 0).
  place: z.number().int().positive().max(32767).nullable().default(null),
  documentNumber: z.string().trim().min(1).max(100),
});

export const eventIdParamsSchema = z.object({
  id: z.uuid(),
});

/** The event body after validation: strings trimmed. */
export type CreateEventInput = z.output<typeof createEventSchema>;

/** The award body after validation: IIN and phone normalized, place filled in. */
export type CreateAwardInput = z.output<typeof createAwardSchema>;

export type EventIdParams = z.output<typeof eventIdParamsSchema>;

// The plain request types must accept exactly what the schemas accept.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const eventRequestMatchesSchema: Same<
  CreateEventRequest,
  z.input<typeof createEventSchema>
> = true;
const awardRequestMatchesSchema: Same<
  CreateAwardRequest,
  z.input<typeof createAwardSchema>
> = true;
void eventRequestMatchesSchema;
void awardRequestMatchesSchema;
