// Rule checks of UC-5 step 2. They run without the LLM, so their result is kept
// even when the model answer is invalid (A2) or the model is unreachable (A1).

export type RuleCode = 'DUPLICATE_DOCUMENT_NUMBER' | 'MANY_AWARDS_FOR_EVENT' | 'FUTURE_EVENT_DATE';

export interface RuleHit {
  code: RuleCode;
  /** Contribution to the flag score, 0..1. */
  weight: number;
}

/** More awards than this for one event is unusual. */
export const MAX_AWARDS_PER_EVENT = 100;

export interface RuleInput {
  eventDate: Date;
  now: Date;
  /** Awards of other organizations with the same document number. */
  duplicateInOtherOrgs: number;
  /** All awards of the event, this one included. */
  awardsInEvent: number;
}

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function runRuleChecks(input: RuleInput): RuleHit[] {
  const hits: RuleHit[] = [];
  if (input.duplicateInOtherOrgs > 0) {
    hits.push({ code: 'DUPLICATE_DOCUMENT_NUMBER', weight: 0.9 });
  }
  if (input.awardsInEvent > MAX_AWARDS_PER_EVENT) {
    hits.push({ code: 'MANY_AWARDS_FOR_EVENT', weight: 0.5 });
  }
  if (utcDay(input.eventDate) > utcDay(input.now)) {
    hits.push({ code: 'FUTURE_EVENT_DATE', weight: 0.7 });
  }
  return hits;
}
