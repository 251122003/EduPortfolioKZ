import type {
  AdminOrganization,
  AdminOrganizationsResponse,
  OrgStatusName,
  UpdateOrganizationStatusRequest,
} from '../types/api';
import { request } from './http';

/** Every organization, `pending` first, then newest first (BE-09). 401 without a session, 403 FORBIDDEN for other roles. */
export function getAdminOrganizations(): Promise<AdminOrganizationsResponse> {
  return request<AdminOrganizationsResponse>('/admin/organizations');
}

/**
 * Changes an organization's status (§9.2, BE-22): verify, reject, suspend or reinstate.
 * 409 ORGANIZATION_STATUS_CONFLICT when the transition is not allowed or the status already changed,
 * 404 NOT_FOUND, 422 VALIDATION_ERROR for a bad id or status.
 */
export function updateOrganizationStatus(id: string, status: OrgStatusName): Promise<AdminOrganization> {
  const body: UpdateOrganizationStatusRequest = { status };
  return request<AdminOrganization>(`/admin/organizations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
