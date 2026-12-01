import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type CreateAwardInput,
  createAwardSchema,
  type CreateEventInput,
  createEventSchema,
  type EventIdParams,
  eventIdParamsSchema,
  type OrganizationAward,
  type OrganizationEvent,
  type OrganizationEventsResponse,
} from './organization-awards.contracts.js';
import { OrganizationAwardsService } from './organization-awards.service.js';

// UC-2: events of the signed-in organization and awards inside them.
// Only validation and delegation here; the verified-organization check lives in the service.
@Controller('events')
@UseGuards(SessionGuard, RolesGuard)
@Roles('organization')
export class EventsController {
  constructor(private readonly organizationAwards: OrganizationAwardsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createEventSchema)) body: CreateEventInput,
  ): Promise<OrganizationEvent> {
    return this.organizationAwards.createEvent(user.userId, body);
  }

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<OrganizationEventsResponse> {
    return this.organizationAwards.listEvents(user.userId);
  }

  @Post(':id/awards')
  @HttpCode(HttpStatus.CREATED)
  createAward(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(eventIdParamsSchema)) params: EventIdParams,
    @Body(new ZodValidationPipe(createAwardSchema)) body: CreateAwardInput,
  ): Promise<OrganizationAward> {
    return this.organizationAwards.createAward(user.userId, params.id, body);
  }
}
