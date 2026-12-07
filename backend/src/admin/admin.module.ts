import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminAiFlagsController } from './admin-ai-flags.controller.js';
import { AdminAiFlagsRepository } from './admin-ai-flags.repository.js';
import { AdminAiFlagsService } from './admin-ai-flags.service.js';
import { AdminOrganizationsController } from './admin-organizations.controller.js';
import { AdminOrganizationsRepository } from './admin-organizations.repository.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';

// Admin panel API: organization list and verification (BE-09), AI flag review (BE-28).
// AuthModule gives the guards and the audit_log repository.
@Module({
  imports: [AuthModule],
  controllers: [AdminOrganizationsController, AdminAiFlagsController],
  providers: [
    AdminOrganizationsService,
    AdminOrganizationsRepository,
    AdminAiFlagsService,
    AdminAiFlagsRepository,
  ],
})
export class AdminModule {}
