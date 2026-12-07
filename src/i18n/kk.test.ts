import { describe, expect, it } from 'vitest';
import { kk } from './kk';
import { ru } from './ru';

/** Paths of string values that are empty after trimming. */
function emptyStrings(value: unknown, path: string): string[] {
  if (typeof value === 'string') return value.trim() === '' ? [path] : [];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => emptyStrings(child, `${path}.${key}`));
}

type ValueKind = 'string' | 'function';

/** Map of every leaf path (e.g. 'nav.login') to the kind of its value. */
function leafKinds(value: unknown, path: string, out: Map<string, ValueKind>): Map<string, ValueKind> {
  if (typeof value === 'string') return out.set(path, 'string');
  if (typeof value === 'function') return out.set(path, 'function');
  if (typeof value !== 'object' || value === null) return out;
  for (const [key, child] of Object.entries(value)) {
    leafKinds(child, path === '' ? key : `${path}.${key}`, out);
  }
  return out;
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

  it('has the same keys and value kinds as ru', () => {
    const ruKinds = leafKinds(ru, '', new Map());
    const kkKinds = leafKinds(kk, '', new Map());
    const missingInKk = [...ruKinds.keys()].filter((path) => !kkKinds.has(path));
    const extraInKk = [...kkKinds.keys()].filter((path) => !ruKinds.has(path));
    const kindMismatch = [...ruKinds]
      .filter(([path, kind]) => kkKinds.has(path) && kkKinds.get(path) !== kind)
      .map(([path, kind]) => `${path}: ru=${kind}, kk=${kkKinds.get(path) ?? ''}`);

    expect(ruKinds.size).toBeGreaterThan(0);
    expect({ missingInKk, extraInKk, kindMismatch }).toEqual({
      missingInKk: [],
      extraInKk: [],
      kindMismatch: [],
    });
  });
});
