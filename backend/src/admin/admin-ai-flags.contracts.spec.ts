import {
  aiFlagIdParamsSchema,
  aiFlagReasonSchema,
  updateAiFlagStatusSchema,
} from './admin-ai-flags.contracts.js';

describe('aiFlagIdParamsSchema', () => {
  it('accepts a UUID and rejects anything else', () => {
    const id = '019ae000-0000-7000-8000-000000000001';
    expect(aiFlagIdParamsSchema.parse({ id })).toEqual({ id });
    expect(aiFlagIdParamsSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('updateAiFlagStatusSchema', () => {
  it.each(['confirmed', 'dismissed'])('accepts the decision %s', (s) => {
    expect(updateAiFlagStatusSchema.parse({ status: s })).toEqual({ status: s });
  });

  it('rejects open, an unknown or a missing status and drops unknown keys', () => {
    expect(updateAiFlagStatusSchema.safeParse({ status: 'open' }).success).toBe(false);
    expect(updateAiFlagStatusSchema.safeParse({ status: 'approved' }).success).toBe(false);
    expect(updateAiFlagStatusSchema.safeParse({}).success).toBe(false);
    expect(updateAiFlagStatusSchema.parse({ status: 'dismissed', awardStatus: 'revoked' })).toEqual({
      status: 'dismissed',
    });
  });
});

describe('aiFlagReasonSchema', () => {
  it('accepts the shapes the AI worker writes', () => {
    expect(aiFlagReasonSchema.parse({ source: 'rule', code: 'FUTURE_EVENT_DATE' })).toEqual({
      source: 'rule',
      code: 'FUTURE_EVENT_DATE',
    });
    expect(
      aiFlagReasonSchema.parse({ source: 'llm', code: 'LLM_ASSESSMENT', details: ['odd place'] }),
    ).toEqual({ source: 'llm', code: 'LLM_ASSESSMENT', details: ['odd place'] });
  });

  it('rejects an unknown rule code, source or a model reason without details', () => {
    expect(aiFlagReasonSchema.safeParse({ source: 'rule', code: 'OTHER' }).success).toBe(false);
    expect(aiFlagReasonSchema.safeParse({ source: 'human', code: 'X' }).success).toBe(false);
    expect(aiFlagReasonSchema.safeParse({ source: 'llm', code: 'LLM_ASSESSMENT' }).success).toBe(
      false,
    );
  });
});
