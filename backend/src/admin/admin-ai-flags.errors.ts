import { ConflictException, type HttpException, NotFoundException } from '@nestjs/common';

// Errors of the admin AI flag endpoints. The client shows its own kk/ru text chosen by `code`.

export function aiFlagNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'AI flag not found',
  });
}

// BE-28: the flag is not `open` any more, or a parallel request reviewed it first.
export function aiFlagStatusConflict(): HttpException {
  return new ConflictException({
    code: 'AI_FLAG_STATUS_CONFLICT',
    message: 'This AI flag has already been reviewed',
  });
}
