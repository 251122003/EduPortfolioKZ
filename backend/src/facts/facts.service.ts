import { Inject, Injectable } from '@nestjs/common';
import { FACTS_CLOCK, type FactsClock } from './facts.clock.js';
import { FactsRepository } from './facts.repository.js';
import type { PublicFact } from './facts.types.js';
import { pickFactForWeek } from './fact-week.js';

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
    if (fact === null) {
      return null;
    }
    return {
      textRu: fact.textRu,
      textKk: fact.textKk,
      sourceName: fact.sourceName,
      sourceUrl: fact.sourceUrl,
      theme: fact.theme,
    };
  }
}
