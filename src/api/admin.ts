import type {
  AdminOrganization,
  AdminOrganizationsResponse,
  UpdateOrganizationStatusRequest,
} from '../types/api';
import { request } from './http';

/** Every organization, `pending` first, then newest first (BE-09). 401 without a session, 403 FORBIDDEN for other roles. */
export function getAdminOrganizations(): Promise<AdminOrganizationsResponse> {
  return request<AdminOrganizationsResponse>('/admin/organizations');
}

/**
 * Verifies a pending organization. 409 ORGANIZATION_STATUS_CONFLICT when it is not pending
 * (for example already verified), 404 NOT_FOUND, 422 VALIDATION_ERROR for a bad id.
 */
export function verifyOrganization(id: string): Promise<AdminOrganization> {
  const body: UpdateOrganizationStatusRequest = { status: 'verified' };
  return request<AdminOrganization>(`/admin/organizations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
