import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationAwardsModule } from '../organization-awards/organization-awards.module.js';
import { AdminChangeRequestsController } from './admin-change-requests.controller.js';
import { ChangeRequestsController } from './change-requests.controller.js';
import { ChangeRequestsRepository } from './change-requests.repository.js';
import { ChangeRequestsService } from './change-requests.service.js';

// Change requests (BE-26, UC-4, FR-6). AuthModule gives the guards and the audit_log repository;
// OrganizationAwardsModule gives the award lock and the participant lookup by IIN hash.
@Module({
  imports: [AuthModule, OrganizationAwardsModule],
  controllers: [ChangeRequestsController, AdminChangeRequestsController],
  providers: [ChangeRequestsService, ChangeRequestsRepository],
})
export class ChangeRequestsModule {}
