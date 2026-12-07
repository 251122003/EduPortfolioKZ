import {
  changeRequestIdParamsSchema,
  createChangeRequestSchema,
  reviewChangeRequestSchema,
} from './change-requests.contracts.js';

const AWARD_ID = '0193a3b4-1111-7000-8000-000000000001';
// Synthetic: valid check digit, belongs to nobody.
const IIN = '080315600016';

describe('createChangeRequestSchema', () => {
  it('accepts a revoke with a trimmed reason', () => {
    expect(
      createChangeRequestSchema.parse({ awardId: AWARD_ID, type: 'revoke', reason: '  Fake  ' }),
    ).toEqual({ awardId: AWARD_ID, type: 'revoke', reason: 'Fake' });
  });

  it('accepts a change of IIN and normalizes the IIN and the phone', () => {
    const parsed = createChangeRequestSchema.parse({
      awardId: AWARD_ID,
      type: 'change_iin',
      reason: 'Typo in IIN',
      payload: { iin: '0803-1560 0016', fullName: ' Аружан ', phone: '8 701 000 00 01' },
    });
    expect(parsed).toEqual({
      awardId: AWARD_ID,
      type: 'change_iin',
      reason: 'Typo in IIN',
      payload: { iin: IIN, fullName: 'Аружан', phone: '+77010000001' },
    });
  });

  it.each([
    ['merge_duplicates', { awardId: AWARD_ID, type: 'merge_duplicates', reason: 'x' }],
    ['an empty reason', { awardId: AWARD_ID, type: 'revoke', reason: '   ' }],
    ['no reason', { awardId: AWARD_ID, type: 'revoke' }],
    [
      'a reason over 1000 characters',
      { awardId: AWARD_ID, type: 'revoke', reason: 'a'.repeat(1001) },
    ],
    ['an awardId that is not a UUID', { awardId: '42', type: 'revoke', reason: 'x' }],
    ['an unknown field', { awardId: AWARD_ID, type: 'revoke', reason: 'x', status: 'approved' }],
    ['a payload on revoke', { awardId: AWARD_ID, type: 'revoke', reason: 'x', payload: {} }],
    ['change_iin without payload', { awardId: AWARD_ID, type: 'change_iin', reason: 'x' }],
    [
      'change_iin with a wrong check digit',
      {
        awardId: AWARD_ID,
        type: 'change_iin',
        reason: 'x',
        payload: { iin: '080315600017', fullName: 'A', phone: '+77010000001' },
      },
    ],
    [
      'change_iin with a foreign phone',
      {
        awardId: AWARD_ID,
        type: 'change_iin',
        reason: 'x',
        payload: { iin: IIN, fullName: 'A', phone: '+15550000000' },
      },
    ],
  ])('refuses %s', (_, body) => {
    expect(createChangeRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('reviewChangeRequestSchema', () => {
  it('accepts approve without a comment', () => {
    expect(reviewChangeRequestSchema.parse({ decision: 'approve' })).toEqual({
      decision: 'approve',
    });
  });

  it('accepts reject with a trimmed comment', () => {
    expect(reviewChangeRequestSchema.parse({ decision: 'reject', comment: ' No proof ' })).toEqual({
      decision: 'reject',
      comment: 'No proof',
    });
  });

  it.each([
    ['reject without a comment', { decision: 'reject' }],
    ['reject with a blank comment', { decision: 'reject', comment: '  ' }],
    ['an unknown decision', { decision: 'pending' }],
    ['an unknown field', { decision: 'approve', status: 'approved' }],
  ])('refuses %s', (_, body) => {
    expect(reviewChangeRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('changeRequestIdParamsSchema', () => {
  it('needs a UUID', () => {
    expect(changeRequestIdParamsSchema.safeParse({ id: AWARD_ID }).success).toBe(true);
    expect(changeRequestIdParamsSchema.safeParse({ id: 'abc' }).success).toBe(false);
  });
});
