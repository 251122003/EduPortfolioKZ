import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { FactsService } from './facts.service.js';
import type { PublicFact, PublicFactsResponse } from './facts.types.js';

// BE-34: public "fact of the week", no session needed.
// Rate limit: no own decorator, so the global default from BE-15 applies
// (RATE_LIMIT_DEFAULT, 60 requests per minute per IP and per endpoint).
@Controller('facts')
export class FactsController {
  constructor(private readonly facts: FactsService) {}

  /** 200 with every active fact in rotation order and the index of the fact of the week. */
  @Get()
  list(): Promise<PublicFactsResponse> {
    return this.facts.listAll();
  }

  /** 200 with the fact of the current ISO week; 204 with no body when there is no active fact. */
  @Get('current')
  async current(@Res({ passthrough: true }) res: Response): Promise<PublicFact | undefined> {
    const fact = await this.facts.getCurrent();
    if (fact === null) {
      res.status(HttpStatus.NO_CONTENT);
      return undefined;
    }
    return fact;
  }
}
