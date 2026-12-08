import { ConflictException, type HttpException, NotFoundException } from '@nestjs/common';

// Errors of organization registration. Messages never repeat the BIN or the email that was sent.
// The client shows its own kk/ru text chosen by `code`.

export function organizationBinExists(): HttpException {
  return new ConflictException({
    code: 'ORGANIZATION_BIN_EXISTS',
    message: 'An organization with this BIN is already registered',
  });
}

export function loginExists(): HttpException {
  return new ConflictException({
    code: 'LOGIN_EXISTS',
    message: 'This email is already in use',
  });
}

/** GET /organizations/:id: the same answer for an unknown and for a not verified organization. */
export function organizationNotFound(): HttpException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Organization not found',
  });
}
