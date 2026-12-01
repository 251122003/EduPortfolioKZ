// Plain API types for the organization endpoints (UC-2), shared by the server and the web client.
// No imports on purpose: the browser code imports this file with `import type`,
// so it must not pull in zod, Prisma or node-only modules.

export type EventLevelName =
  'school' | 'district' | 'regional' | 'national' | 'international';
export type AwardTypeName = 'diploma' | 'certificate';
export type AwardStatusName = 'active' | 'corrected' | 'revoked';

/** What the client sends to POST /events. */
export interface CreateEventRequest {
  title: string;
  /** Event date as YYYY-MM-DD. */
  date: string;
  level: EventLevelName;
  subject: string;
}

/** One event of the signed-in organization: 201 from POST /events, item of GET /events. */
export interface OrganizationEvent {
  id: string;
  title: string;
  /** Event date as YYYY-MM-DD. */
  date: string;
  level: EventLevelName;
  subject: string;
}

/** 200 from GET /events. Newest event date first. */
export interface OrganizationEventsResponse {
  events: OrganizationEvent[];
}

/** What the client sends to POST /events/:id/awards. */
export interface CreateAwardRequest {
  /** 12 digits; spaces and dashes are allowed and removed. */
  iin: string;
  fullName: string;
  /** Kazakhstan mobile number, for example +7 701 123 45 67. */
  phone: string;
  type: AwardTypeName;
  /** Place taken (1, 2, 3, ...); null or absent when there is no place. */
  place?: number | null | undefined;
  documentNumber: string;
}

/**
 * One award of the signed-in organization: 201 from POST /events/:id/awards, item of GET /awards.
 * Never contains IIN, phone, the student id or encrypted fields.
 */
export interface OrganizationAward {
  id: string;
  type: AwardTypeName;
  place: number | null;
  documentNumber: string;
  status: AwardStatusName;
  /** Full name as the organization entered it for the participant. */
  participantName: string;
  event: {
    id: string;
    title: string;
    /** Event date as YYYY-MM-DD. */
    date: string;
  };
  /** ISO 8601 timestamp. */
  createdAt: string;
}

/** 200 from GET /awards. Newest award first. */
export interface OrganizationAwardsResponse {
  awards: OrganizationAward[];
}
