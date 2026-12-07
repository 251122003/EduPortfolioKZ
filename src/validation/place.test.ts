import { describe, expect, it } from 'vitest';
import { MAX_PLACE, parsePlace } from './place';

describe('parsePlace', () => {
  it('gives null for an empty text', () => {
    expect(parsePlace('')).toBeNull();
    expect(parsePlace('  ')).toBeNull();
  });

  it('gives the number for a whole number from 1 to the maximum', () => {
    expect(parsePlace(' 1 ')).toBe(1);
    expect(parsePlace(String(MAX_PLACE))).toBe(MAX_PLACE);
  });

  it.each([['0'], ['1.5'], ['-1'], ['abc'], [String(MAX_PLACE + 1)]])('gives undefined for %s', (text) => {
    expect(parsePlace(text)).toBeUndefined();
  });
});
