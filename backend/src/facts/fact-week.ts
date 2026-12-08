// BE-34: which fact is shown this week. Pure functions, so tests can pass any date.

const DAY_MS = 24 * 60 * 60 * 1000;

/** ISO 8601 week number (1..53) of the date, counted in UTC. */
export function isoWeek(date: Date): number {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  // Monday = 1 ... Sunday = 7. The Thursday of this week decides the ISO year.
  const weekday = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.floor((day.getTime() - yearStart) / DAY_MS / 7) + 1;
}

export interface OrderedFact {
  id: string;
  createdAt: Date;
}

/** A copy of the facts in rotation order: created_at, then id. */
export function sortForRotation<T extends OrderedFact>(facts: readonly T[]): T[] {
  return [...facts].sort((a, b) => {
    const byTime = a.createdAt.getTime() - b.createdAt.getTime();
    if (byTime !== 0) {
      return byTime;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Index of the fact of the week in a rotation of `count` facts: ISO week mod count. 0 when empty. */
export function weekIndex(count: number, now: Date): number {
  return count === 0 ? 0 : isoWeek(now) % count;
}

/**
 * The fact of the week: facts sorted by created_at, then id; index = ISO week mod count.
 * Returns null for an empty list. The input order does not matter.
 */
export function pickFactForWeek<T extends OrderedFact>(facts: readonly T[], now: Date): T | null {
  if (facts.length === 0) {
    return null;
  }
  const sorted = sortForRotation(facts);
  return sorted[weekIndex(sorted.length, now)];
}
