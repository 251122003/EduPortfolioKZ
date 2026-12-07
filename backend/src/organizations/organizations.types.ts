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
