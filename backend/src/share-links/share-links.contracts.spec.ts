import {
  createShareLinkSchema,
  shareLinkIdParamsSchema,
  verificationParamsSchema,
} from './share-links.contracts.js';

const A = '019a6f2e-1c2b-7d3e-8f40-123456789abc';
const B = '019a6f2e-1c2b-7d3e-8f40-123456789abd';

describe('createShareLinkSchema', () => {
  it('fills 30 days and removes repeated ids', () => {
    expect(createShareLinkSchema.parse({ awardIds: [A, B, A] })).toEqual({
      awardIds: [A, B],
      expiresInDays: 30,
    });
  });

  it('accepts 1 and 365 days', () => {
    expect(createShareLinkSchema.parse({ awardIds: [A], expiresInDays: 1 }).expiresInDays).toBe(1);
    expect(createShareLinkSchema.parse({ awardIds: [A], expiresInDays: 365 }).expiresInDays).toBe(
      365,
    );
  });

  it.each([
    ['no awards', { awardIds: [] }],
    ['a missing list', {}],
    ['an id that is not a UUID', { awardIds: ['42'] }],
    ['more than 100 awards', { awardIds: Array.from({ length: 101 }, () => A) }],
    ['0 days', { awardIds: [A], expiresInDays: 0 }],
    ['366 days', { awardIds: [A], expiresInDays: 366 }],
    ['a fractional day', { awardIds: [A], expiresInDays: 1.5 }],
  ])('rejects %s', (_, body) => {
    expect(createShareLinkSchema.safeParse(body).success).toBe(false);
  });
});

describe('params', () => {
  it('needs a UUID link id', () => {
    expect(shareLinkIdParamsSchema.safeParse({ id: A }).success).toBe(true);
    expect(shareLinkIdParamsSchema.safeParse({ id: 'x' }).success).toBe(false);
  });

  it('limits the token length', () => {
    expect(verificationParamsSchema.safeParse({ token: 'abc' }).success).toBe(true);
    expect(verificationParamsSchema.safeParse({ token: 'x'.repeat(129) }).success).toBe(false);
  });
});
