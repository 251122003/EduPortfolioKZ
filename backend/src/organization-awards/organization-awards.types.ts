// Plain API types for the organization endpoints (UC-2), shared by the server and the web client.
// No imports on purpose: the browser code imports this file with `import type`,
// so it must not pull in zod, Prisma or node-only modules.

export type EventLevelName = 'school' | 'district' | 'regional' | 'national' | 'international';
export type AwardTypeName = 'diploma' | 'certificate';
export type AwardStatusName = 'active' | 'corrected' | 'revoked';

/** What the client sends to POST /events. */
export interface CreateEventRequest {
  title: string;
  /** Event date as YYYY-MM-DD. */
  date: string;
  level: EventLevelName;
  subject: string;
  /** Optional announcement text, 1–2000 characters after trimming. */
  description?: string | undefined;
  /** Optional registration link: absolute https:// URL with a host, up to 2048 characters. */
  registrationUrl?: string | undefined;
  /** Optional registration deadline as YYYY-MM-DD. */
  registrationDeadline?: string | undefined;
  /** Show the event in the public announcements; false when absent. */
  showInAnnouncements?: boolean | undefined;
}

/**
 * One event of the signed-in organization: 201 from POST /events, item of GET /events.
 * Events created without the announcement fields have null, null, null and false.
 */
export interface OrganizationEvent {
  id: string;
  title: string;
  /** Event date as YYYY-MM-DD. */
  date: string;
  level: EventLevelName;
  subject: string;
  description: string | null;
  registrationUrl: string | null;
  /** Registration deadline as YYYY-MM-DD, or null. */
  registrationDeadline: string | null;
  showInAnnouncements: boolean;
}

/**
 * One item of the public GET /announcements (BE-32): an announced event dated after today
 * (Asia/Almaty) of an organization that is verified now. Dates are YYYY-MM-DD; absent optional
 * values are null.
 */
export interface EventAnnouncement {
  id: string;
  title: string;
  date: string;
  level: EventLevelName;
  subject: string;
  description: string | null;
  registrationUrl: string | null;
  registrationDeadline: string | null;
  organization: { name: string };
}

/** 200 from GET /announcements. Nearest event first; no limit. */
export interface AnnouncementsResponse {
  announcements: EventAnnouncement[];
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
 * What the client sends to PATCH /awards/:id (UC-4 A1). At least one field; any other field is refused.
 * IIN, phone, full name and type cannot be changed here.
 */
export interface UpdateAwardRequest {
  /** Place taken (1, 2, 3, ...); null removes the place. */
  place?: number | null | undefined;
  documentNumber?: string | undefined;
  /** Moves the award to a new event with this title; the other awards of the old event stay as they are. */
  eventTitle?: string | undefined;
}

/**
 * One award of the signed-in organization: 201 from POST /events/:id/awards, 200 from
 * PATCH /awards/:id, item of GET /awards.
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
