import type { MeResponse, OrganizationAward } from '../types/api';

/** Test helper: an award issued by the organization; pass fields to override. */
export function makeOrgAward(overrides: Partial<OrganizationAward> = {}): OrganizationAward {
  return {
    id: 'oa1',
    type: 'diploma',
    place: 1,
    documentNumber: 'DOC-2025-001',
    status: 'active',
    participantName: 'Иванов Иван',
    event: { id: 'e1', title: 'Городская олимпиада', date: '2025-03-15' },
    createdAt: '2025-03-20T09:30:00.000Z',
    ...overrides,
  };
}

/** Test helper: a signed-in organization user with the given organization status. */
export function makeOrgUser(status: 'pending' | 'verified' | 'rejected' | 'suspended' = 'verified'): MeResponse {
  return {
    userId: 'u2',
    role: 'organization',
    locale: 'ru',
    studentId: null,
    organization: { id: 'o1', name: 'Школа № 1', status },
  };
}
