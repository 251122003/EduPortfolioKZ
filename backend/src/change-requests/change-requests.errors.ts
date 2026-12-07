import { ConflictException, type HttpException, NotFoundException } from '@nestjs/common';

// Errors of the change request endpoints (BE-26). Messages never contain IIN, phone or names.
// The client shows its own kk/ru text chosen by `code`. Award errors (404, 409 AWARD_REVOKED,
// 409 PARTICIPANT_DATA_MISMATCH, 403 ORGANIZATION_NOT_VERIFIED) come from organization-awards.errors.ts.

export function changeRequestNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Change request not found',
  });
}

// UC-4: the award already has a request waiting for the Admin.
export function changeRequestPending(): HttpException {
  return new ConflictException({
    code: 'CHANGE_REQUEST_PENDING',
    message: 'This award already has a pending change request',
  });
}

// §9.5: only a `pending` request can be decided; also when a parallel request decided it first.
export function changeRequestStatusConflict(): HttpException {
  return new ConflictException({
    code: 'CHANGE_REQUEST_STATUS_CONFLICT',
    message: 'This change request has already been reviewed',
  });
}

// change_iin to the IIN the award already has.
export function sameIin(): HttpException {
  return new ConflictException({
    code: 'SAME_IIN',
    message: 'The award already belongs to this IIN',
  });
}
