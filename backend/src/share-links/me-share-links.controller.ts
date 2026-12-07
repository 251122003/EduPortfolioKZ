import {
  Body,
  Controller,
  Delete,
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
  type CreateShareLinkInput,
  createShareLinkSchema,
  type ShareLinkCreatedResponse,
  type ShareLinkIdParams,
  shareLinkIdParamsSchema,
  type StudentShareLinksResponse,
} from './share-links.contracts.js';
import { ShareLinksService } from './share-links.service.js';

// UC-3: the signed-in student's share links. Only validation and delegation here.
@Controller('me/share-links')
@UseGuards(SessionGuard, RolesGuard)
@Roles('student')
export class MeShareLinksController {
  constructor(private readonly shareLinks: ShareLinksService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createShareLinkSchema)) body: CreateShareLinkInput,
  ): Promise<ShareLinkCreatedResponse> {
    return this.shareLinks.create(user.userId, body);
  }

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<StudentShareLinksResponse> {
    return this.shareLinks.list(user.userId);
  }

  /** Revokes the link; the row stays (revoked_at is set). */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(shareLinkIdParamsSchema)) params: ShareLinkIdParams,
  ): Promise<void> {
    return this.shareLinks.revoke(user.userId, params.id);
  }
}
