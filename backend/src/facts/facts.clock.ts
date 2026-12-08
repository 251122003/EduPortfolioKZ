// BE-34: the fact of the week depends on the current date. The clock is a provider,
// so e2e tests can fix the date with `overrideProvider(FACTS_CLOCK)`.

export interface FactsClock {
  now(): Date;
}

export const FACTS_CLOCK = Symbol('FACTS_CLOCK');

export const systemFactsClock: FactsClock = { now: () => new Date() };
