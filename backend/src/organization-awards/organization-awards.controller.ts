import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import type { OrganizationAwardsResponse } from './organization-awards.contracts.js';
import { OrganizationAwardsService } from './organization-awards.service.js';

// UC-2: all awards of the signed-in organization. No body, query or params to validate.
@Controller('awards')
@UseGuards(SessionGuard, RolesGuard)
@Roles('organization')
export class OrganizationAwardsController {
  constructor(private readonly organizationAwards: OrganizationAwardsService) {}

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<OrganizationAwardsResponse> {
    return this.organizationAwards.listAwards(user.userId);
  }
}
