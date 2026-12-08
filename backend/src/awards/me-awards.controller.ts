import { Controller, Get, Header, Param, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session/current-user.decorator.js';
import { Roles } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { SessionUser } from '../auth/session/session.service.js';
import { StrictRateLimit } from '../common/rate-limit/rate-limit.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type AwardIdParams,
  awardIdParamsSchema,
  type CertificateQuery,
  certificateQuerySchema,
} from './award-certificate.contracts.js';
import { AwardCertificateService } from './award-certificate.service.js';
import type { StudentAwardsResponse } from './awards.types.js';
import { StudentAwardsService } from './student-awards.service.js';

// Student's own data (FR-12, BE-33). Only validation and delegation here.
@Controller('me')
@UseGuards(SessionGuard, RolesGuard)
@Roles('student')
export class MeAwardsController {
  constructor(
    private readonly studentAwards: StudentAwardsService,
    private readonly certificates: AwardCertificateService,
  ) {}

  @Get('awards')
  awards(@CurrentUser() user: SessionUser): Promise<StudentAwardsResponse> {
    return this.studentAwards.listForUser(user.userId);
  }

  /**
   * Confirmation PDF of one own award (BE-33). Every call creates a share link and renders a PDF,
   * so the strict rate limit applies. The PDF carries a fresh token: it is never cached.
   */
  @Get('awards/:id/certificate.pdf')
  @StrictRateLimit()
  @Header('Cache-Control', 'no-store')
  async certificate(
    @CurrentUser() user: SessionUser,
    @Param(new ZodValidationPipe(awardIdParamsSchema)) params: AwardIdParams,
    @Query(new ZodValidationPipe(certificateQuerySchema)) query: CertificateQuery,
  ): Promise<StreamableFile> {
    const { pdf, fileName } = await this.certificates.build(user.userId, params.id, query.lang);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
      length: pdf.length,
    });
  }
}
