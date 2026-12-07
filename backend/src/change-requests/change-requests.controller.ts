import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type CreateChangeRequestInput,
  createChangeRequestSchema,
  type OrganizationChangeRequest,
  type OrganizationChangeRequestsResponse,
} from './change-requests.contracts.js';
import { ChangeRequestsService } from './change-requests.service.js';

// BE-26 (UC-4): a verified organization requests a global change of its own award and lists its
// requests. Only validation and delegation here. Rate limit: the global default
// (RATE_LIMIT_DEFAULT, 60 requests per minute per IP and per endpoint).
@Controller('change-requests')
@UseGuards(SessionGuard, RolesGuard)
@Roles('organization')
export class ChangeRequestsController {
  constructor(private readonly changeRequests: ChangeRequestsService) {}

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createChangeRequestSchema)) body: CreateChangeRequestInput,
  ): Promise<OrganizationChangeRequest> {
    return this.changeRequests.create(user.userId, body);
  }

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<OrganizationChangeRequestsResponse> {
    return this.changeRequests.listOwn(user.userId);
  }
}
