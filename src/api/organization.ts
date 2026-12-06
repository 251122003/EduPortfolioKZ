import type { OrganizationAwardsResponse } from '../types/api';
import { request } from './http';

/**
 * All awards of the signed-in organization (UC-2), newest first.
 * 403 FORBIDDEN for other roles, 403 ORGANIZATION_NOT_VERIFIED when the organization is not verified.
 */
export function getOrganizationAwards(): Promise<OrganizationAwardsResponse> {
  return request<OrganizationAwardsResponse>('/awards');
}
