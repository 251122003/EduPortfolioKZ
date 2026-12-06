import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminOrganizationsController } from './admin-organizations.controller.js';
import { AdminOrganizationsRepository } from './admin-organizations.repository.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';

// Admin panel API (BE-09, reduced): organization list and verification.
// AuthModule gives the guards and the audit_log repository.
@Module({
  imports: [AuthModule],
  controllers: [AdminOrganizationsController],
  providers: [AdminOrganizationsService, AdminOrganizationsRepository],
})
export class AdminModule {}
