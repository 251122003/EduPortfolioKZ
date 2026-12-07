import { Controller, Get, Param } from '@nestjs/common';
import { StrictRateLimit } from '../common/rate-limit/rate-limit.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type VerificationParams,
  verificationParamsSchema,
  type VerificationResponse,
} from './share-links.contracts.js';
import { ShareLinksService } from './share-links.service.js';

// UC-3 steps 4-5: public verification, no session. Strict per-IP limit (NFR-7, UC-3 A4),
// so tokens cannot be guessed by brute force.
@Controller('v')
export class VerificationController {
  constructor(private readonly shareLinks: ShareLinksService) {}

  @Get(':token')
  @StrictRateLimit()
  verify(
    @Param(new ZodValidationPipe(verificationParamsSchema)) params: VerificationParams,
  ): Promise<VerificationResponse> {
    return this.shareLinks.verify(params.token);
  }
}
