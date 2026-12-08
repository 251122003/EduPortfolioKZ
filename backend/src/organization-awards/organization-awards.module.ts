import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CLOCK, systemClock } from '../auth/clock.js';
import { AnnouncementsController } from './announcements.controller.js';
import { AnnouncementsService } from './announcements.service.js';
import { EventsController } from './events.controller.js';
import { OrganizationAwardsController } from './organization-awards.controller.js';
import { OrganizationAwardsRepository } from './organization-awards.repository.js';
import { OrganizationAwardsService } from './organization-awards.service.js';
import { ParticipantResolver } from './participant-resolver.js';

// Events and awards as a verified organization enters them (UC-2), and the public
// announcements of upcoming events (BE-32). AuthModule gives the guards and the students and
// audit_log repositories. The clock decides which events are still upcoming.
// The repository and the participant resolver are also used by change requests (BE-26).
@Module({
  imports: [AuthModule],
  controllers: [EventsController, OrganizationAwardsController, AnnouncementsController],
  providers: [
    OrganizationAwardsService,
    OrganizationAwardsRepository,
    ParticipantResolver,
    AnnouncementsService,
    { provide: CLOCK, useValue: systemClock },
  ],
  exports: [OrganizationAwardsRepository, ParticipantResolver],
})
export class OrganizationAwardsModule {}
