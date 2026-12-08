// Plain API types for the organization registration endpoint (BE-21), shared by the server and the web client.
// No imports on purpose: the browser code imports this file with `import type`,
// so it must not pull in zod, Prisma or node-only modules.

export const organizationTypes = ['school', 'university', 'organizer', 'other'] as const;
export type OrganizationTypeName = (typeof organizationTypes)[number];

/** What the client sends to POST /organizations: the organization and its first staff account. */
export interface RegisterOrganizationRequest {
  name: string;
  /** 12 digits, no check digit. */
  bin: string;
  type: OrganizationTypeName;
  /** Business contact of the organization (person, position, website). Not a phone number. */
  contact: string;
  /** Staff email; becomes the login (lower-cased). */
  email: string;
  password: string;
}

/** 201 from POST /organizations. The staff member signs in with POST /auth/login. */
export interface OrganizationRegisteredResponse {
  id: string;
  status: 'pending';
}

/** One event on the public organization page (FE-28). No ids, awards or participants. */
export interface PublicOrganizationEvent {
  title: string;
  subject: string;
  /** Event date as YYYY-MM-DD. */
  date: string;
  level: 'school' | 'district' | 'regional' | 'national' | 'international';
}

/**
 * 200 from GET /organizations/:id: a verified organization and its newest events (at most 50).
 * No BIN, status, staff accounts, emails, awards or student data.
 */
export interface PublicOrganization {
  id: string;
  name: string;
  type: OrganizationTypeName;
  /** Business contact entered at registration. */
  contact: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** Newest event first. */
  events: PublicOrganizationEvent[];
}

/** One item of GET /organizations. */
export interface PublicOrganizationListItem {
  id: string;
  name: string;
  type: OrganizationTypeName;
}

/** 200 from GET /organizations: every verified organization, by name. */
export interface PublicOrganizationsResponse {
  organizations: PublicOrganizationListItem[];
}
