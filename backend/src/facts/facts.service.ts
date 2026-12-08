import { Inject, Injectable } from '@nestjs/common';
import { FACTS_CLOCK, type FactsClock } from './facts.clock.js';
import { type ActiveFactRow, FactsRepository } from './facts.repository.js';
import type { PublicFact, PublicFactsResponse } from './facts.types.js';
import { pickFactForWeek, sortForRotation, weekIndex } from './fact-week.js';

// BE-34: the public "fact of the week" for the home page.
@Injectable()
export class FactsService {
  constructor(
    private readonly repository: FactsRepository,
    @Inject(FACTS_CLOCK) private readonly clock: FactsClock,
  ) {}

  /** GET /facts/current. Null when there is no active fact (the controller answers 204). */
  async getCurrent(): Promise<PublicFact | null> {
    const fact = pickFactForWeek(await this.repository.findActive(), this.clock.now());
    return fact === null ? null : toPublicFact(fact);
  }

  /** GET /facts. Every active fact in rotation order and the index of the fact of the week. */
  async listAll(): Promise<PublicFactsResponse> {
    const sorted = sortForRotation(await this.repository.findActive());
    return {
      facts: sorted.map(toPublicFact),
      currentIndex: weekIndex(sorted.length, this.clock.now()),
    };
  }
}

/** Only the fields the home page shows: no id or dates. */
function toPublicFact(fact: ActiveFactRow): PublicFact {
  return {
    textRu: fact.textRu,
    textKk: fact.textKk,
    sourceName: fact.sourceName,
    sourceUrl: fact.sourceUrl,
    theme: fact.theme,
  };
}
