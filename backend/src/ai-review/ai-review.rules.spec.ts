import { MAX_AWARDS_PER_EVENT, runRuleChecks } from './ai-review.rules.js';

describe('runRuleChecks', () => {
  const now = new Date('2026-12-08T23:30:00.000Z');
  const base = {
    eventDate: new Date('2026-10-15T00:00:00.000Z'),
    now,
    duplicateInOtherOrgs: 0,
    awardsInEvent: 1,
  };

  it('finds nothing in a normal award', () => {
    expect(runRuleChecks(base)).toEqual([]);
  });

  it('flags a document number used by another organization', () => {
    expect(runRuleChecks({ ...base, duplicateInOtherOrgs: 1 })).toEqual([
      { code: 'DUPLICATE_DOCUMENT_NUMBER', weight: 0.9 },
    ]);
  });

  it('flags more than the allowed number of awards for one event', () => {
    expect(runRuleChecks({ ...base, awardsInEvent: MAX_AWARDS_PER_EVENT })).toEqual([]);
    expect(runRuleChecks({ ...base, awardsInEvent: MAX_AWARDS_PER_EVENT + 1 })).toEqual([
      { code: 'MANY_AWARDS_FOR_EVENT', weight: 0.5 },
    ]);
  });

  it('flags an event date after today (UTC day)', () => {
    expect(runRuleChecks({ ...base, eventDate: new Date('2026-12-08T00:00:00.000Z') })).toEqual([]);
    expect(runRuleChecks({ ...base, eventDate: new Date('2026-12-09T00:00:00.000Z') })).toEqual([
      { code: 'FUTURE_EVENT_DATE', weight: 0.7 },
    ]);
  });

  it('reports every rule that fires', () => {
    const hits = runRuleChecks({
      eventDate: new Date('2027-01-01T00:00:00.000Z'),
      now,
      duplicateInOtherOrgs: 2,
      awardsInEvent: 500,
    });
    expect(hits.map((hit) => hit.code)).toEqual([
      'DUPLICATE_DOCUMENT_NUMBER',
      'MANY_AWARDS_FOR_EVENT',
      'FUTURE_EVENT_DATE',
    ]);
  });
});
