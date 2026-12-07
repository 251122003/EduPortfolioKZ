import {
  ForbiddenException,
  GoneException,
  type HttpException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

// Errors of UC-3. Messages never contain the token, IIN, phone or names.
// The client shows its own kk/ru text chosen by `code`.

// An unknown, foreign or revoked award: one answer, so it does not tell which awards exist.
export function awardsNotShareable(): HttpException {
  return new UnprocessableEntityException({
    code: 'AWARDS_NOT_SHAREABLE',
    message: 'Only own awards that are not revoked can be shared',
  });
}

// FR-11, UC-1 A6: a student under 18 without guardian consent cannot share awards yet.
export function guardianConsentRequired(): HttpException {
  return new ForbiddenException({
    code: 'GUARDIAN_CONSENT_REQUIRED',
    message: 'Guardian consent is required to share awards',
  });
}

// Unknown link id, or a link of another student. Also an unknown token (UC-3 A2): no hints.
export function shareLinkNotFound(): HttpException {
  return new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
}

// UC-3 A1, FR-15: expired or revoked. One code: the page says "the link is no longer valid".
export function shareLinkGone(): HttpException {
  return new GoneException({
    code: 'SHARE_LINK_GONE',
    message: 'The link is no longer valid',
  });
}
