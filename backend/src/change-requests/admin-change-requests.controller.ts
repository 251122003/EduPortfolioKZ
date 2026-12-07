import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type AdminChangeRequest,
  type AdminChangeRequestsResponse,
  type ChangeRequestIdParams,
  changeRequestIdParamsSchema,
  type ReviewChangeRequestInput,
  reviewChangeRequestSchema,
} from './change-requests.contracts.js';
import { ChangeRequestsService } from './change-requests.service.js';

// BE-26 (UC-4 steps 3-4, A3): the admin lists all change requests and approves or rejects one.
// Rate limit: the global default (RATE_LIMIT_DEFAULT, 60 requests per minute per IP and per endpoint).
@Controller('admin/change-requests')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class AdminChangeRequestsController {
  constructor(private readonly changeRequests: ChangeRequestsService) {}

  @Get()
  list(): Promise<AdminChangeRequestsResponse> {
    return this.changeRequests.listAll();
  }

  @Patch(':id')
  review(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(changeRequestIdParamsSchema)) params: ChangeRequestIdParams,
    @Body(new ZodValidationPipe(reviewChangeRequestSchema)) body: ReviewChangeRequestInput,
  ): Promise<AdminChangeRequest> {
    return this.changeRequests.review(user.userId, params.id, body);
  }
}
