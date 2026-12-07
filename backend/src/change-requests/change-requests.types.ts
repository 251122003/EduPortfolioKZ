// Plain API types for change requests (BE-26, UC-4, FR-6), shared by the server and the web client.
// No imports on purpose: the browser code imports this file with `import type`,
// so it must not pull in zod, Prisma or node-only modules.

/**
 * Kinds of global change an organization can request. `merge_duplicates` exists in the database
 * enum but is not accepted by the API yet (see docs/limitations.md).
 */
export type ChangeRequestTypeName = 'revoke' | 'change_iin';

export type ChangeRequestStatusName = 'pending' | 'approved' | 'rejected';

/** Admin decision about a `pending` request (§9.5). */
export type ChangeRequestDecisionName = 'approve' | 'reject';

/** The participant an award moves to after an approved change of IIN. */
export interface ChangeIinPayload {
  /** 12 digits; spaces and dashes are allowed and removed. */
  iin: string;
  fullName: string;
  /** Kazakhstan mobile number, for example +7 701 123 45 67. */
  phone: string;
}

/** What the client sends to POST /change-requests. `reason` is required. */
export type CreateChangeRequestRequest =
  | { awardId: string; type: 'revoke'; reason: string }
  | { awardId: string; type: 'change_iin'; reason: string; payload: ChangeIinPayload };

/**
 * One change request of the signed-in organization: 201 from POST /change-requests, item of
 * GET /change-requests. Never contains IIN, phone, full name or the new IIN of a `change_iin` request.
 */
export interface OrganizationChangeRequest {
  id: string;
  type: ChangeRequestTypeName;
  status: ChangeRequestStatusName;
  reason: string;
  /** Admin comment; required when rejected, optional when approved, null while pending. */
  reviewComment: string | null;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** ISO 8601 timestamp; null while pending. */
  reviewedAt: string | null;
  award: {
    id: string;
    documentNumber: string;
    status: 'active' | 'corrected' | 'revoked';
    event: {
      title: string;
      /** YYYY-MM-DD. */
      date: string;
    };
  };
}

/** 200 from GET /change-requests. Newest first. */
export interface OrganizationChangeRequestsResponse {
  changeRequests: OrganizationChangeRequest[];
}

/**
 * One change request as the admin sees it: item of GET /admin/change-requests, 200 from
 * PATCH /admin/change-requests/:id. Never contains IIN, phone, full name, the student id or the
 * award id; for `change_iin` only the fact of the change is shown, not the new IIN.
 */
export interface AdminChangeRequest {
  id: string;
  type: ChangeRequestTypeName;
  status: ChangeRequestStatusName;
  reason: string;
  reviewComment: string | null;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** ISO 8601 timestamp; null while pending. */
  reviewedAt: string | null;
  organization: { name: string };
  award: {
    documentNumber: string;
    type: 'diploma' | 'certificate';
    place: number | null;
    status: 'active' | 'corrected' | 'revoked';
    event: {
      title: string;
      /** YYYY-MM-DD. */
      date: string;
      level: 'school' | 'district' | 'regional' | 'national' | 'international';
    };
  };
}

/** 200 from GET /admin/change-requests. `pending` first, then newest first. */
export interface AdminChangeRequestsResponse {
  changeRequests: AdminChangeRequest[];
}

/** What the client sends to PATCH /admin/change-requests/:id. `comment` is required to reject. */
export interface ReviewChangeRequestRequest {
  decision: ChangeRequestDecisionName;
  comment?: string | undefined;
}
