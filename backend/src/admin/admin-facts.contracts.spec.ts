import { createFactSchema, factIdParamsSchema, updateFactSchema } from './admin-facts.contracts.js';

const valid = {
  textRu: 'Факт',
  textKk: 'Дерек',
  sourceName: 'UN',
  sourceUrl: 'https://www.un.org/en/observances/education-day',
  theme: 'world',
};

describe('factIdParamsSchema', () => {
  it('accepts a UUID and rejects anything else', () => {
    const id = '019ae000-0000-7000-8000-000000000001';
    expect(factIdParamsSchema.parse({ id })).toEqual({ id });
    expect(factIdParamsSchema.safeParse({ id: '1' }).success).toBe(false);
  });
});

describe('createFactSchema', () => {
  it('accepts a valid fact, trims texts and keeps active optional', () => {
    expect(createFactSchema.parse({ ...valid, textRu: '  Факт  ' })).toEqual(valid);
    expect(createFactSchema.parse({ ...valid, active: false })).toEqual({
      ...valid,
      active: false,
    });
  });

  it.each([
    'http://www.un.org/',
    'ftp://un.org/file',
    'javascript:alert(1)',
    'not a url',
    'https//un.org',
  ])('rejects the non-https source %s', (sourceUrl) => {
    expect(createFactSchema.safeParse({ ...valid, sourceUrl }).success).toBe(false);
  });

  it('checks lengths: texts 1-500, source name 1-100', () => {
    expect(createFactSchema.safeParse({ ...valid, textRu: '   ' }).success).toBe(false);
    expect(createFactSchema.safeParse({ ...valid, textKk: 'a'.repeat(501) }).success).toBe(false);
    expect(createFactSchema.safeParse({ ...valid, textKk: 'a'.repeat(500) }).success).toBe(true);
    expect(createFactSchema.safeParse({ ...valid, sourceName: '' }).success).toBe(false);
    expect(createFactSchema.safeParse({ ...valid, sourceName: 'a'.repeat(101) }).success).toBe(
      false,
    );
  });

  it('rejects an unknown theme and missing fields', () => {
    expect(createFactSchema.safeParse({ ...valid, theme: 'sport' }).success).toBe(false);
    expect(createFactSchema.safeParse({ textRu: 'Факт' }).success).toBe(false);
  });
});

describe('updateFactSchema', () => {
  it('accepts any one field', () => {
    expect(updateFactSchema.parse({ active: false })).toEqual({ active: false });
    expect(updateFactSchema.parse({ theme: 'books' })).toEqual({ theme: 'books' });
  });

  it('rejects an empty body, unknown keys only and a non-https source', () => {
    expect(updateFactSchema.safeParse({}).success).toBe(false);
    expect(updateFactSchema.safeParse({ id: 'x' }).success).toBe(false);
    expect(updateFactSchema.safeParse({ sourceUrl: 'http://un.org' }).success).toBe(false);
  });
});
