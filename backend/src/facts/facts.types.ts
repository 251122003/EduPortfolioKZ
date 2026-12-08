// Plain API types for the "fact of the week" endpoints (BE-34), shared by the server and the web client.
// No imports on purpose: the browser code imports this file with `import type`,
// so it must not pull in zod, Prisma or node-only modules.

/** Themes in display order; the web client maps each one to an icon. */
export const factThemes = [
  'history',
  'science',
  'world',
  'kazakhstan',
  'school',
  'university',
  'books',
] as const;

export type FactThemeName = (typeof factThemes)[number];

/** 200 from GET /facts/current (public). 204 with no body when there is no active fact. */
export interface PublicFact {
  textRu: string;
  textKk: string;
  sourceName: string;
  /** Always an https link. */
  sourceUrl: string;
  theme: FactThemeName;
}

/**
 * 200 from GET /facts (public): every active fact in rotation order (created_at, then id),
 * with no ids or dates. `currentIndex` is the fact of the current ISO week; 0 when the list is empty.
 */
export interface PublicFactsResponse {
  facts: PublicFact[];
  currentIndex: number;
}

/** One fact as the admin sees it: item of GET /admin/facts, 201 from POST, 200 from PATCH. */
export interface AdminFact extends PublicFact {
  id: string;
  active: boolean;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

/** 200 from GET /admin/facts. Newest first. */
export interface AdminFactsResponse {
  facts: AdminFact[];
}

/** What the client sends to POST /admin/facts. `active` defaults to true. */
export interface CreateFactRequest {
  textRu: string;
  textKk: string;
  sourceName: string;
  sourceUrl: string;
  theme: FactThemeName;
  active?: boolean;
}

/** What the client sends to PATCH /admin/facts/:id. At least one field. */
export interface UpdateFactRequest {
  textRu?: string;
  textKk?: string;
  sourceName?: string;
  sourceUrl?: string;
  theme?: FactThemeName;
  active?: boolean;
}
