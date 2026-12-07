import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type AdminAiFlag,
  type AdminAiFlagsResponse,
  type AiFlagIdParams,
  aiFlagIdParamsSchema,
  type UpdateAiFlagStatusInput,
  updateAiFlagStatusSchema,
} from './admin-ai-flags.contracts.js';
import { AdminAiFlagsService } from './admin-ai-flags.service.js';

// BE-28 (UC-5 step 4): the admin lists AI flags and confirms or dismisses an open one.
// Rate limit: no own decorator, so the global default from BE-15 applies
// (RATE_LIMIT_DEFAULT, 60 requests per minute per IP and per endpoint).
@Controller('admin/ai-flags')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class AdminAiFlagsController {
  constructor(private readonly flags: AdminAiFlagsService) {}

  @Get()
  list(): Promise<AdminAiFlagsResponse> {
    return this.flags.listFlags();
  }

  @Patch(':id')
  updateStatus(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(aiFlagIdParamsSchema)) params: AiFlagIdParams,
    @Body(new ZodValidationPipe(updateAiFlagStatusSchema)) body: UpdateAiFlagStatusInput,
  ): Promise<AdminAiFlag> {
    return this.flags.updateStatus(user.userId, params.id, body.status);
  }
}
