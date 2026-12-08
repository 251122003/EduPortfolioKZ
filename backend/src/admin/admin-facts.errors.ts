import { type HttpException, NotFoundException } from '@nestjs/common';

// Errors of the admin fact endpoints. The client shows its own kk/ru text chosen by `code`.

export function factNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Fact not found',
  });
}
