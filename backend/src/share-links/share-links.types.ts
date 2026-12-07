// Plain API types for share links and public verification (UC-3), shared by the server
// and the web client. No imports on purpose: the browser code imports this file with
// `import type`, so it must not pull in zod, Prisma or node-only modules.

export type ShareLinkStatusName = 'active' | 'expired' | 'revoked';

/** What the client sends to POST /me/share-links. */
export interface CreateShareLinkRequest {
  /** Own awards to show, 1–100; a revoked award cannot be shared. */
  awardIds: string[];
  /** Validity in days, 1–365; 30 when absent. */
  expiresInDays?: number | undefined;
}

/**
 * 201 from POST /me/share-links. The only answer that carries the token (inside `url`):
 * the server keeps only its hash, so the link cannot be shown again.
 */
export interface ShareLinkCreatedResponse {
  id: string;
  /** APP_BASE_URL + /v/<token>. */
  url: string;
  /** ISO 8601 timestamp. */
  expiresAt: string;
}

/** One link in GET /me/share-links. Never contains the token or its hash. */
export interface StudentShareLink {
  id: string;
  status: ShareLinkStatusName;
  awardIds: string[];
  /** ISO 8601 timestamps. */
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

/** 200 from GET /me/share-links. Newest first. */
export interface StudentShareLinksResponse {
  links: StudentShareLink[];
}

/** One award on the public verification page. */
export interface VerificationAward {
  type: 'diploma' | 'certificate';
  place: number | null;
  documentNumber: string;
  /** Current status; `revoked` is shown with a visible mark (UC-3 A3). */
  status: 'active' | 'corrected' | 'revoked';
  event: {
    title: string;
    subject: string;
    /** Event date as YYYY-MM-DD. */
    date: string;
    level: 'school' | 'district' | 'regional' | 'national' | 'international';
  };
  organization: {
    name: string;
    status: 'pending' | 'verified' | 'rejected' | 'suspended';
  };
}

/** 200 from GET /v/:token (public). Never contains IIN, phone or any internal id. */
export interface VerificationResponse {
  studentName: string;
  /** ISO 8601 timestamp. */
  expiresAt: string;
  awards: VerificationAward[];
}
