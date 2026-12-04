import { describe, expect, it } from 'vitest';
import { checkIin, normalizeIin } from './iin';

describe('normalizeIin', () => {
  it('removes spaces and dashes', () => {
    expect(normalizeIin(' 080101-500 125 ')).toBe('080101500125');
  });
});

describe('checkIin', () => {
  it.each([
    ['080101500125', 'first pass gives the check digit'],
    ['080101500711', 'second pass gives the check digit'],
    ['080101 500125', 'spaces between groups'],
    ['080101-500125', 'dashes between groups'],
  ])('accepts %s (%s)', (iin) => {
    expect(checkIin(iin)).toBe('ok');
  });

  it.each([[''], ['08010150012'], ['0801015001250'], ['08010150012a']])(
    'reports a wrong format for "%s"',
    (iin) => {
      expect(checkIin(iin)).toBe('format');
    },
  );

  it.each([
    ['080101000125', 'digit 7 is 0'],
    ['080101700125', 'digit 7 is 7'],
    ['080231500125', '31 February'],
    ['081301500125', 'month 13'],
    ['080100500125', 'day 0'],
    ['080101500123', 'wrong check digit'],
    ['080101500712', 'wrong check digit after the second pass'],
    ['080101500700', 'both passes give 10'],
  ])('rejects %s (%s)', (iin) => {
    expect(checkIin(iin)).toBe('invalid');
  });
});
