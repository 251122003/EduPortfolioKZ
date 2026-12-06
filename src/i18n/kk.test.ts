import { describe, expect, it } from 'vitest';
import { kk } from './kk';

/** Paths of string values that are empty after trimming. */
function emptyStrings(value: unknown, path: string): string[] {
  if (typeof value === 'string') return value.trim() === '' ? [path] : [];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => emptyStrings(child, `${path}.${key}`));
}

describe('kk dictionary', () => {
  it('has no empty texts', () => {
    expect(emptyStrings(kk, 'kk')).toEqual([]);
  });

  it('builds texts with numbers', () => {
    expect(kk.otp.resendIn(42)).toBe('Қайта жіберуге 42 с кейін болады');
    expect(kk.otp.attemptsLeft(2)).toBe('Қате код. Қалған әрекет саны: 2');
    expect(kk.awards.place(1)).toBe('1 орын');
  });
});
