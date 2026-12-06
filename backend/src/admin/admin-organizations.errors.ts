import { ConflictException, type HttpException, NotFoundException } from '@nestjs/common';

// Errors of the admin organization endpoints. The client shows its own kk/ru text chosen by `code`.

export function organizationNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Organization not found',
  });
}

// BE-09: only pending -> verified is allowed; any other transition, or a repeated one, is a conflict.
export function organizationStatusConflict(): HttpException {
  return new ConflictException({
    code: 'ORGANIZATION_STATUS_CONFLICT',
    message: 'Only a pending organization can be verified',
  });
}
