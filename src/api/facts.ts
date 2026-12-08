import type {
  AdminFact,
  AdminFactsResponse,
  CreateFactRequest,
  PublicFact,
  PublicFactsResponse,
  UpdateFactRequest,
} from '../types/api';
import { request } from './http';

/** The fact of the current ISO week (BE-34). Undefined when the server answers 204 (no active fact). */
export function getCurrentFact(): Promise<PublicFact | undefined> {
  return request<PublicFact | undefined>('/facts/current');
}

/** Every active fact in rotation order and the index of the fact of the week. Empty list: no facts. */
export function getFacts(): Promise<PublicFactsResponse> {
  return request<PublicFactsResponse>('/facts');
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

/** Deletes a fact for good; the server keeps a copy in audit_log. 204; 404 NOT_FOUND. */
export async function deleteFact(id: string): Promise<void> {
  await request<undefined>(`/admin/facts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
