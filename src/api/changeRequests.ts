import type {
  AdminChangeRequest,
  AdminChangeRequestsResponse,
  ChangeRequestDecisionName,
  CreateChangeRequestRequest,
  OrganizationChangeRequest,
  OrganizationChangeRequestsResponse,
  ReviewChangeRequestRequest,
} from '../types/api';
import { request } from './http';

/**
 * Asks the Admin for a global change of an own award (UC-4 step 1): `revoke` or `change_iin`.
 * 403 FORBIDDEN / ORGANIZATION_NOT_VERIFIED, 404 NOT_FOUND, 409 AWARD_REVOKED, CHANGE_REQUEST_PENDING,
 * SAME_IIN, PARTICIPANT_DATA_MISMATCH, 422 VALIDATION_ERROR. The answer never contains the new IIN.
 */
export function createChangeRequest(body: CreateChangeRequestRequest): Promise<OrganizationChangeRequest> {
  return request<OrganizationChangeRequest>('/change-requests', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** Change requests for every award of the signed-in organization, newest first. */
export function getChangeRequests(): Promise<OrganizationChangeRequestsResponse> {
  return request<OrganizationChangeRequestsResponse>('/change-requests');
}

/** Every change request (admin only), `pending` first, then newest first. */
export function getAdminChangeRequests(): Promise<AdminChangeRequestsResponse> {
  return request<AdminChangeRequestsResponse>('/admin/change-requests');
}

/**
 * Approves or rejects a `pending` request (UC-4 steps 3–4, A3); `comment` is required to reject.
 * 404 NOT_FOUND, 409 CHANGE_REQUEST_STATUS_CONFLICT, SAME_IIN, PARTICIPANT_DATA_MISMATCH, 422 VALIDATION_ERROR.
 */
export function reviewChangeRequest(
  id: string,
  decision: ChangeRequestDecisionName,
  comment?: string,
): Promise<AdminChangeRequest> {
  const body: ReviewChangeRequestRequest = comment === undefined ? { decision } : { decision, comment };
  return request<AdminChangeRequest>(`/admin/change-requests/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
