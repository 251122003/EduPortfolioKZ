import { z } from 'zod';
import { newPasswordSchema, staffLoginSchema } from '../auth/auth.contracts.js';
import { organizationTypes, type RegisterOrganizationRequest } from './organizations.types.js';

export { organizationTypes } from './organizations.types.js';
export type {
  OrganizationRegisteredResponse,
  OrganizationTypeName,
  PublicOrganization,
  PublicOrganizationEvent,
  PublicOrganizationListItem,
  PublicOrganizationsResponse,
  RegisterOrganizationRequest,
} from './organizations.types.js';

// Params of GET /organizations/:id (FE-28). Not a UUID: 422 VALIDATION_ERROR.
export const organizationIdParamsSchema = z.object({
  id: z.uuid(),
});

export type OrganizationIdParams = z.output<typeof organizationIdParamsSchema>;

// Request schema for POST /organizations (FR-1). The server validates with it;
// the plain types in organizations.types.ts are what the web client uses.

// A Kazakhstan phone has 10 or 11 digits. The contact is stored in plain text, so it must not
// hold a phone number (claude.md hard rule 1); an address or a website has fewer digits.
const MAX_CONTACT_DIGITS = 9;

export const registerOrganizationSchema = z.object({
  name: z.string().trim().min(1).max(255),
  // Same rule as the database CHECK organizations_bin_format: bin ~ '^[0-9]{12}$'.
  bin: z.string().regex(/^\d{12}$/, { message: 'BIN must be 12 digits' }),
  type: z.enum(organizationTypes),
  contact: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine((value) => (value.match(/\d/g) ?? []).length <= MAX_CONTACT_DIGITS, {
      message: 'Contact must not contain a phone number',
    }),
  email: staffLoginSchema,
  password: newPasswordSchema,
});

/** The body after validation: name and contact trimmed, email trimmed and lower-cased. */
export type RegisterOrganizationInput = z.output<typeof registerOrganizationSchema>;

// The plain request type must accept exactly what the schema accepts.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const registerRequestMatchesSchema: Same<
  RegisterOrganizationRequest,
  z.input<typeof registerOrganizationSchema>
> = true;
void registerRequestMatchesSchema;
