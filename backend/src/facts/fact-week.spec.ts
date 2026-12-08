import { isoWeek, pickFactForWeek, sortForRotation, weekIndex } from './fact-week.js';

describe('sortForRotation', () => {
  it('sorts by created_at, then id, without changing the input', () => {
    const a = { id: 'a', createdAt: new Date('2026-01-01T00:00:00Z') };
    const b = { id: 'b', createdAt: new Date('2026-01-02T00:00:00Z') };
    const c = { id: 'c', createdAt: new Date('2026-01-02T00:00:00Z') };
    const input = [c, b, a];
    expect(sortForRotation(input)).toEqual([a, b, c]);
    expect(input).toEqual([c, b, a]);
  });
});

describe('weekIndex', () => {
  it('is the ISO week mod count, and 0 for an empty rotation', () => {
    const week50 = new Date('2026-12-08T10:00:00Z');
    expect(weekIndex(3, week50)).toBe(2);
    expect(weekIndex(7, week50)).toBe(1);
    expect(weekIndex(1, week50)).toBe(0);
    expect(weekIndex(0, week50)).toBe(0);
  });
});

describe('isoWeek', () => {
  it.each([
    ['2026-01-01T12:00:00Z', 1], // Thursday: week 1 of 2026
    ['2026-12-08T10:00:00Z', 50],
    ['2026-12-28T00:00:00Z', 53], // 2026 has 53 ISO weeks
    ['2027-01-03T23:59:59Z', 53], // Sunday still in week 53 of 2026
    ['2027-01-04T00:00:00Z', 1], // Monday: week 1 of 2027
    ['2021-01-01T00:00:00Z', 53], // Friday belongs to week 53 of 2020
  ])('%s is week %i', (iso, week) => {
    expect(isoWeek(new Date(iso))).toBe(week);
  });
});

describe('pickFactForWeek', () => {
  const a = { id: 'a', createdAt: new Date('2026-01-01T00:00:00Z') };
  const b = { id: 'b', createdAt: new Date('2026-01-02T00:00:00Z') };
  const c = { id: 'c', createdAt: new Date('2026-01-02T00:00:00Z') };

  it('returns null when there are no facts', () => {
    expect(pickFactForWeek([], new Date('2026-12-08T00:00:00Z'))).toBeNull();
  });

  it('takes the ISO week mod count of facts sorted by created_at, then id', () => {
    const facts = [c, a, b]; // input order does not matter
    // Week 50 -> 50 % 3 = 2 -> c (b and c share created_at, b < c by id)
    expect(pickFactForWeek(facts, new Date('2026-12-08T00:00:00Z'))).toBe(c);
    // Week 1 -> 1 % 3 = 1 -> b
    expect(pickFactForWeek(facts, new Date('2026-01-01T00:00:00Z'))).toBe(b);
    // Week 3 -> 0 -> a
    expect(pickFactForWeek(facts, new Date('2026-01-14T00:00:00Z'))).toBe(a);
  });

  it('gives the same fact for every day of one week', () => {
    const facts = [a, b, c];
    const monday = pickFactForWeek(facts, new Date('2026-12-07T00:00:00Z'));
    const sunday = pickFactForWeek(facts, new Date('2026-12-13T23:59:59Z'));
    expect(sunday).toBe(monday);
  });
});
