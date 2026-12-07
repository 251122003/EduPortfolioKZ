import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type AwardIdParams,
  awardIdParamsSchema,
  type OrganizationAward,
  type OrganizationAwardsResponse,
  type UpdateAwardInput,
  updateAwardSchema,
} from './organization-awards.contracts.js';
import { OrganizationAwardsService } from './organization-awards.service.js';

// UC-2: all awards of the signed-in organization; UC-4 A1: edit of one own award.
// Only validation and delegation here; ownership and status checks live in the service.
@Controller('awards')
@UseGuards(SessionGuard, RolesGuard)
@Roles('organization')
export class OrganizationAwardsController {
  constructor(private readonly organizationAwards: OrganizationAwardsService) {}

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<OrganizationAwardsResponse> {
    return this.organizationAwards.listAwards(user.userId);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(awardIdParamsSchema)) params: AwardIdParams,
    @Body(new ZodValidationPipe(updateAwardSchema)) body: UpdateAwardInput,
  ): Promise<OrganizationAward> {
    return this.organizationAwards.updateAward(user.userId, params.id, body);
  }
}
