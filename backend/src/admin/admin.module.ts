import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminAiFlagsController } from './admin-ai-flags.controller.js';
import { AdminAiFlagsRepository } from './admin-ai-flags.repository.js';
import { AdminAiFlagsService } from './admin-ai-flags.service.js';
import { AdminFactsController } from './admin-facts.controller.js';
import { AdminFactsRepository } from './admin-facts.repository.js';
import { AdminFactsService } from './admin-facts.service.js';
import { AdminOrganizationsController } from './admin-organizations.controller.js';
import { AdminOrganizationsRepository } from './admin-organizations.repository.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';

// Admin panel API: organization list and verification (BE-09), AI flag review (BE-28),
// facts of the week (BE-34).
// AuthModule gives the guards and the audit_log repository.
@Module({
  imports: [AuthModule],
  controllers: [AdminOrganizationsController, AdminAiFlagsController, AdminFactsController],
  providers: [
    AdminOrganizationsService,
    AdminOrganizationsRepository,
    AdminAiFlagsService,
    AdminAiFlagsRepository,
    AdminFactsService,
    AdminFactsRepository,
  ],
})
export class AdminModule {}
