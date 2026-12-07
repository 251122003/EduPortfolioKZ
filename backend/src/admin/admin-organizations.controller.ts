import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type AdminOrganization,
  type AdminOrganizationsResponse,
  type OrganizationIdParams,
  organizationIdParamsSchema,
  type UpdateOrganizationStatusInput,
  updateOrganizationStatusSchema,
} from './admin-organizations.contracts.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';

// BE-09, BE-22: the admin lists organizations and changes their status (§9.2).
// Rate limit: no own decorator, so the global default from BE-15 applies
// (RATE_LIMIT_DEFAULT, 60 requests per minute per IP and per endpoint).
@Controller('admin/organizations')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class AdminOrganizationsController {
  constructor(private readonly organizations: AdminOrganizationsService) {}

  @Get()
  list(): Promise<AdminOrganizationsResponse> {
    return this.organizations.listOrganizations();
  }

  @Patch(':id')
  updateStatus(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(organizationIdParamsSchema)) params: OrganizationIdParams,
    @Body(new ZodValidationPipe(updateOrganizationStatusSchema))
    body: UpdateOrganizationStatusInput,
  ): Promise<AdminOrganization> {
    return this.organizations.updateStatus(user.userId, params.id, body.status);
  }
}
