// Plain API types for the admin organization endpoints (BE-09), shared by the server and the web client.
// No imports on purpose: the browser code imports this file with `import type`,
// so it must not pull in zod, Prisma or node-only modules.

export type OrgStatusName = 'pending' | 'verified' | 'rejected' | 'suspended';

/** One organization as the admin sees it: 200 from PATCH /admin/organizations/:id, item of the list. */
export interface AdminOrganization {
  id: string;
  name: string;
  status: OrgStatusName;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

/** 200 from GET /admin/organizations. `pending` first, then newest first. */
export interface AdminOrganizationsResponse {
  organizations: AdminOrganization[];
}

/**
 * What the client sends to PATCH /admin/organizations/:id. Allowed (§9.2): pending -> verified,
 * pending -> rejected, verified -> suspended, suspended -> verified; anything else is 409.
 */
export interface UpdateOrganizationStatusRequest {
  status: OrgStatusName;
}
