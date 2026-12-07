import type { AdminChangeRequest, OrganizationChangeRequest } from '../types/api';

/** Test helper: a pending change request as the organization sees it; pass fields to override. */
export function makeOrgChangeRequest(overrides: Partial<OrganizationChangeRequest> = {}): OrganizationChangeRequest {
  return {
    id: 'cr1',
    type: 'revoke',
    status: 'pending',
    reason: 'Выдана по ошибке',
    reviewComment: null,
    createdAt: '2026-12-06T09:00:00.000Z',
    reviewedAt: null,
    award: {
      id: 'oa1',
      documentNumber: 'DOC-2025-001',
      status: 'active',
      event: { title: 'Городская олимпиада', date: '2025-03-15' },
    },
    ...overrides,
  };
}

/** Test helper: a pending change request as the admin sees it; pass fields to override. */
export function makeAdminChangeRequest(overrides: Partial<AdminChangeRequest> = {}): AdminChangeRequest {
  return {
    id: 'cr1',
    type: 'revoke',
    status: 'pending',
    reason: 'Выдана по ошибке',
    reviewComment: null,
    createdAt: '2026-12-06T09:00:00.000Z',
    reviewedAt: null,
    organization: { name: 'Demo School' },
    award: {
      documentNumber: 'DOC-001',
      type: 'diploma',
      place: 1,
      status: 'active',
      event: { title: 'City Olympiad', date: '2025-03-15', level: 'regional' },
    },
    ...overrides,
  };
}
