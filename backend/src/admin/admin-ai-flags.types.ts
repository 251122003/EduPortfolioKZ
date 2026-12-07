// Plain API types for the admin AI flag endpoints (BE-28), shared by the server and the web client.
// No imports on purpose: the browser code imports this file with `import type`,
// so it must not pull in zod, Prisma or node-only modules.

export type AiFlagStatusName = 'open' | 'confirmed' | 'dismissed';

/** Decision the admin can make about an `open` flag (UC-5 step 4). */
export type AiFlagDecisionName = 'confirmed' | 'dismissed';

/** Rule checks of the AI worker (backend/src/ai-review/ai-review.rules.ts). */
export type AiRuleCodeName = 'DUPLICATE_DOCUMENT_NUMBER' | 'MANY_AWARDS_FOR_EVENT' | 'FUTURE_EVENT_DATE';

/**
 * One reason of a flag. A rule gives only its code; the model gives free text in `details`
 * (model output, never translated).
 */
export type AiFlagReason =
  | { source: 'rule'; code: AiRuleCodeName }
  | { source: 'llm'; code: 'LLM_ASSESSMENT'; details: string[] };

/**
 * One AI flag as the admin sees it: item of GET /admin/ai-flags, 200 from PATCH /admin/ai-flags/:id.
 * Never contains IIN, phone, full name or the student id.
 */
export interface AdminAiFlag {
  id: string;
  /** 0..1, the highest rule weight or model score. */
  score: number;
  reasons: AiFlagReason[];
  /** Model name; null when only the rule checks were used. */
  model: string | null;
  status: AiFlagStatusName;
  /** ISO 8601 timestamp. */
  createdAt: string;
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
    organization: { name: string };
  };
}

/** 200 from GET /admin/ai-flags. `open` first, then newest first. */
export interface AdminAiFlagsResponse {
  flags: AdminAiFlag[];
}

/** What the client sends to PATCH /admin/ai-flags/:id. Only an `open` flag can change; anything else is 409. */
export interface UpdateAiFlagStatusRequest {
  status: AiFlagDecisionName;
}
