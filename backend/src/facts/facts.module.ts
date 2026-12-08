import { Module } from '@nestjs/common';
import { FACTS_CLOCK, systemFactsClock } from './facts.clock.js';
import { FactsController } from './facts.controller.js';
import { FactsRepository } from './facts.repository.js';
import { FactsService } from './facts.service.js';

// "Fact of the week" (BE-34): the public endpoint. The admin endpoints live in AdminModule.
@Module({
  controllers: [FactsController],
  providers: [FactsService, FactsRepository, { provide: FACTS_CLOCK, useValue: systemFactsClock }],
})
export class FactsModule {}
