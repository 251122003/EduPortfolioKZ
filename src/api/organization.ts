import type {
  CreateAwardRequest,
  CreateEventRequest,
  OrganizationAward,
  OrganizationAwardsResponse,
  OrganizationEvent,
  OrganizationEventsResponse,
  UpdateAwardRequest,
} from '../types/api';
import { request } from './http';

/**
 * All awards of the signed-in organization (UC-2), newest first.
 * 403 FORBIDDEN for other roles, 403 ORGANIZATION_NOT_VERIFIED when the organization is not verified.
 */
export function getOrganizationAwards(): Promise<OrganizationAwardsResponse> {
  return request<OrganizationAwardsResponse>('/awards');
}

/** Events of the signed-in organization, newest date first. Same 403 errors as above. */
export function getEvents(): Promise<OrganizationEventsResponse> {
  return request<OrganizationEventsResponse>('/events');
}

/** Creates an event. 422 VALIDATION_ERROR for a bad body. */
export function createEvent(body: CreateEventRequest): Promise<OrganizationEvent> {
  return request<OrganizationEvent>('/events', { method: 'POST', body: JSON.stringify(body) });
}

/**
 * Issues an award in the event. 404 NOT_FOUND (unknown event), 409 AWARD_EXISTS,
 * 409 PARTICIPANT_DATA_MISMATCH, 422 VALIDATION_ERROR.
 */
export function createAward(eventId: string, body: CreateAwardRequest): Promise<OrganizationAward> {
  return request<OrganizationAward>(`/events/${encodeURIComponent(eventId)}/awards`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * Edits place, document number or event title of an own award (UC-4 A1); send only changed fields.
 * 403 FORBIDDEN (another organization's award), 404 NOT_FOUND, 409 AWARD_EXISTS,
 * 409 AWARD_REVOKED, 422 VALIDATION_ERROR.
 */
export function updateAward(id: string, body: UpdateAwardRequest): Promise<OrganizationAward> {
  return request<OrganizationAward>(`/awards/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
