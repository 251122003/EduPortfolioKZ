import { z } from 'zod';
import type { UpdateOrganizationStatusRequest } from './admin-organizations.types.js';

export type {
  AdminOrganization,
  AdminOrganizationsResponse,
  OrgStatusName,
  UpdateOrganizationStatusRequest,
} from './admin-organizations.types.js';

// Request schemas for the admin organization endpoints. The server validates with them;
// the plain types in admin-organizations.types.ts are what the web client uses.

export const orgStatuses = ['pending', 'verified', 'rejected', 'suspended'] as const;

export const organizationIdParamsSchema = z.object({
  id: z.uuid(),
});

// Any known status passes validation; the service answers 409 for a transition it does not allow.
export const updateOrganizationStatusSchema = z.object({
  status: z.enum(orgStatuses),
});

export type OrganizationIdParams = z.output<typeof organizationIdParamsSchema>;

export type UpdateOrganizationStatusInput = z.output<typeof updateOrganizationStatusSchema>;

// The plain request type must accept exactly what the schema accepts.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const statusRequestMatchesSchema: Same<
  UpdateOrganizationStatusRequest,
  z.input<typeof updateOrganizationStatusSchema>
> = true;
void statusRequestMatchesSchema;
