import { ConflictException, type HttpException, NotFoundException } from '@nestjs/common';

// Errors of the admin organization endpoints. The client shows its own kk/ru text chosen by `code`.

export function organizationNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Organization not found',
  });
}

// BE-09, BE-22: a transition outside §9.2 (including the same status), or one that lost a race.
export function organizationStatusConflict(): HttpException {
  return new ConflictException({
    code: 'ORGANIZATION_STATUS_CONFLICT',
    message: 'This organization status change is not allowed',
  });
}
