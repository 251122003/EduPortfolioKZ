import type { PublicOrganization } from '../types/api';
import { request } from './http';

/**
 * Public page data of a verified organization (FE-28); needs no session.
 * 404 NOT_FOUND for an unknown or not verified organization, 422 VALIDATION_ERROR for a bad id.
 */
export function getPublicOrganization(id: string): Promise<PublicOrganization> {
  return request<PublicOrganization>(`/organizations/${encodeURIComponent(id)}`);
}
