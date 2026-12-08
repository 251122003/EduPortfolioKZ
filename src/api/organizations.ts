import type { PublicOrganization, PublicOrganizationsResponse } from '../types/api';
import { request } from './http';

/**
 * Verified organizations by name for the home page (FE-27); needs no session.
 * The server keeps the order: by name, then by id.
 */
export function getPublicOrganizations(): Promise<PublicOrganizationsResponse> {
  return request<PublicOrganizationsResponse>('/organizations');
}

/**
 * Public page data of a verified organization (FE-28); needs no session.
 * 404 NOT_FOUND for an unknown or not verified organization, 422 VALIDATION_ERROR for a bad id.
 */
export function getPublicOrganization(id: string): Promise<PublicOrganization> {
  return request<PublicOrganization>(`/organizations/${encodeURIComponent(id)}`);
}
