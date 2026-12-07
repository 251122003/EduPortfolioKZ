import {
  ConflictException,
  ForbiddenException,
  type HttpException,
  NotFoundException,
} from '@nestjs/common';

// Errors of UC-2. Messages never contain IIN, phone or names.
// The client shows its own kk/ru text chosen by `code`.

// FR-2: only a verified organization creates and sees events and awards.
export function organizationNotVerified(): HttpException {
  return new ForbiddenException({
    code: 'ORGANIZATION_NOT_VERIFIED',
    message: 'Organization is not verified',
  });
}

// Unknown event, or an event of another organization: the answer does not tell which.
export function eventNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Event not found',
  });
}

// PATCH /awards/:id with an unknown award id.
export function awardNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Award not found',
  });
}

// UC-4 A4: a revoked award cannot be edited (only an Admin restore changes it).
export function awardRevoked(): HttpException {
  return new ConflictException({
    code: 'AWARD_REVOKED',
    message: 'The award is revoked and cannot be edited',
  });
}

// UC-2 A2, and UC-4 A1 when the new document number is taken.
export function awardExists(): HttpException {
  return new ConflictException({
    code: 'AWARD_EXISTS',
    message: 'An award with this document number already exists',
  });
}

// UC-2 A4: the IIN is known, but the full name or the phone differs.
// One text for every reason, so it does not tell which field differs.
export function participantDataMismatch(): HttpException {
  return new ConflictException({
    code: 'PARTICIPANT_DATA_MISMATCH',
    message: 'Participant data does not match the existing record',
  });
}
