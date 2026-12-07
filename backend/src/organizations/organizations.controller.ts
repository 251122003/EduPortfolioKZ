import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { StrictRateLimit } from '../common/rate-limit/rate-limit.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type OrganizationRegisteredResponse,
  type RegisterOrganizationInput,
  registerOrganizationSchema,
} from './organizations.contracts.js';
import { OrganizationsService } from './organizations.service.js';

// FR-1 (BE-21): public organization registration, no session needed.
// Strict rate limit (RATE_LIMIT_STRICT, 10 per minute per IP): every request creates an account
// and costs an argon2 hash. No SMS is sent, so the SMS limit does not fit here.
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  @StrictRateLimit()
  @HttpCode(HttpStatus.CREATED)
  register(
    @Body(new ZodValidationPipe(registerOrganizationSchema)) body: RegisterOrganizationInput,
  ): Promise<OrganizationRegisteredResponse> {
    return this.organizations.register(body);
  }
}
