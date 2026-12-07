import type { StudentShareLink, VerificationAward, VerificationResponse } from '../types/api';

/** Test helper: an active link; pass fields to override. */
export function makeShareLink(overrides: Partial<StudentShareLink> = {}): StudentShareLink {
  return {
    id: 'l1',
    status: 'active',
    awardIds: ['a1'],
    createdAt: '2025-04-01T10:00:00.000Z',
    expiresAt: '2025-05-01T10:00:00.000Z',
    revokedAt: null,
    ...overrides,
  };
}

/** Test helper: an active award of the verification page; pass fields to override. */
export function makeVerificationAward(overrides: Partial<VerificationAward> = {}): VerificationAward {
  return {
    type: 'diploma',
    place: 1,
    documentNumber: 'DOC-2025-001',
    status: 'active',
    event: {
      title: 'Городская олимпиада',
      subject: 'mathematics',
      date: '2025-03-15',
      level: 'regional',
    },
    organization: { name: 'Школа № 1', status: 'verified' },
    ...overrides,
  };
}

/** Test helper: a verification answer with one active award. */
export function makeVerification(overrides: Partial<VerificationResponse> = {}): VerificationResponse {
  return {
    studentName: 'Иванов Иван Иванович',
    expiresAt: '2025-05-01T10:00:00.000Z',
    awards: [makeVerificationAward()],
    ...overrides,
  };
}
