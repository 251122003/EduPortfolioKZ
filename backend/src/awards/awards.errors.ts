import { ConflictException, type HttpException, NotFoundException } from '@nestjs/common';

// Errors of the student award endpoints (BE-33). Messages never contain IIN, phone or names.
// The client shows its own kk/ru text chosen by `code`.

// An unknown award or another student's award: one answer, so it does not tell which awards exist.
export function awardNotFound(): HttpException {
  return new NotFoundException({ code: 'NOT_FOUND', message: 'Award not found' });
}

// A revoked award gets no confirmation PDF.
export function awardRevoked(): HttpException {
  return new ConflictException({
    code: 'AWARD_REVOKED',
    message: 'The award is revoked',
  });
}
