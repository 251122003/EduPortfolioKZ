import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EventsController } from './events.controller.js';
import { OrganizationAwardsController } from './organization-awards.controller.js';
import { OrganizationAwardsRepository } from './organization-awards.repository.js';
import { OrganizationAwardsService } from './organization-awards.service.js';

// Events and awards as a verified organization enters them (UC-2).
// AuthModule gives the guards and the students and audit_log repositories.
@Module({
  imports: [AuthModule],
  controllers: [EventsController, OrganizationAwardsController],
  providers: [OrganizationAwardsService, OrganizationAwardsRepository],
})
export class OrganizationAwardsModule {}
