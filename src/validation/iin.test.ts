import { describe, expect, it } from 'vitest';
import { checkIin, isMinorIin, normalizeIin } from './iin';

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

describe('isMinorIin', () => {
  const today = new Date('2026-12-07T10:00:00Z');

  it('is true for a student born in 2010', () => {
    expect(isMinorIin('100515550011', today)).toBe(true);
    expect(isMinorIin('100515 550011', today)).toBe(true);
  });

  it('is false on the 18th birthday', () => {
    expect(isMinorIin('081207550001', today)).toBe(false);
  });

  it('is true the day before the 18th birthday', () => {
    expect(isMinorIin('081208550007', today)).toBe(true);
  });

  it('is false for an adult', () => {
    expect(isMinorIin('080101500125', today)).toBe(false);
  });

  it.each([[''], ['10051555001'], ['100515550012']])('is false for an incomplete or invalid IIN "%s"', (iin) => {
    expect(isMinorIin(iin, today)).toBe(false);
  });

  it('counts from the current date by default', () => {
    expect(isMinorIin('080101500125')).toBe(false);
  });
});
