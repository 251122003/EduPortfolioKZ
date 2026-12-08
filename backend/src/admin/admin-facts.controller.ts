import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
  type AdminFact,
  type AdminFactsResponse,
  type CreateFactInput,
  createFactSchema,
  type FactIdParams,
  factIdParamsSchema,
  type UpdateFactInput,
  updateFactSchema,
} from './admin-facts.contracts.js';
import { AdminFactsService } from './admin-facts.service.js';

// BE-34: the admin manages the facts of the week. No session: 401; not an admin: 403.
// Rate limit: no own decorator, so the global default from BE-15 applies
// (RATE_LIMIT_DEFAULT, 60 requests per minute per IP and per endpoint).
@Controller('admin/facts')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class AdminFactsController {
  constructor(private readonly facts: AdminFactsService) {}

  @Get()
  list(): Promise<AdminFactsResponse> {
    return this.facts.listFacts();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createFactSchema)) body: CreateFactInput,
  ): Promise<AdminFact> {
    return this.facts.createFact(user.userId, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(factIdParamsSchema)) params: FactIdParams,
    @Body(new ZodValidationPipe(updateFactSchema)) body: UpdateFactInput,
  ): Promise<AdminFact> {
    return this.facts.updateFact(user.userId, params.id, body);
  }

  /** 204 on success; 404 NOT_FOUND for an unknown id. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(factIdParamsSchema)) params: FactIdParams,
  ): Promise<void> {
    return this.facts.deleteFact(user.userId, params.id);
  }
}
