import type { OrganizationRegisteredResponse, RegisterOrganizationRequest } from '../types/api';
import { request } from './http';

/**
 * Sends an organization registration request with its first staff account (FR-1, BE-21).
 * 409 ORGANIZATION_BIN_EXISTS or LOGIN_EXISTS, 422 VALIDATION_ERROR, 429 TOO_MANY_REQUESTS.
 */
export function registerOrganization(
  body: RegisterOrganizationRequest,
): Promise<OrganizationRegisteredResponse> {
  return request<OrganizationRegisteredResponse>('/organizations', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
