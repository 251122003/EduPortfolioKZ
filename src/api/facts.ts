import type { AdminFact, AdminFactsResponse, CreateFactRequest, PublicFact, UpdateFactRequest } from '../types/api';
import { request } from './http';

/** The fact of the current ISO week (BE-34). Undefined when the server answers 204 (no active fact). */
export function getCurrentFact(): Promise<PublicFact | undefined> {
  return request<PublicFact | undefined>('/facts/current');
}

/** Every fact, newest first. 401 without a session, 403 FORBIDDEN for other roles. */
export function getAdminFacts(): Promise<AdminFactsResponse> {
  return request<AdminFactsResponse>('/admin/facts');
}

/** Adds a fact. 422 VALIDATION_ERROR for a bad field, e.g. a source that is not https. */
export function createFact(body: CreateFactRequest): Promise<AdminFact> {
  return request<AdminFact>('/admin/facts', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** Changes fields of a fact, including `active`. 404 NOT_FOUND, 422 VALIDATION_ERROR. */
export function updateFact(id: string, body: UpdateFactRequest): Promise<AdminFact> {
  return request<AdminFact>(`/admin/facts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
