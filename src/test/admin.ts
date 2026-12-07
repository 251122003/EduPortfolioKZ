import type { AdminAiFlag, AdminOrganization, MeResponse } from '../types/api';

/** Test helper: an open AI flag as the admin sees it; pass fields to override. */
export function makeAiFlag(overrides: Partial<AdminAiFlag> = {}): AdminAiFlag {
  return {
    id: 'f1',
    score: 0.7,
    reasons: [{ source: 'rule', code: 'FUTURE_EVENT_DATE' }],
    model: null,
    status: 'open',
    createdAt: '2026-12-05T08:30:00.000Z',
    award: {
      documentNumber: 'DOC-001',
      type: 'diploma',
      place: 1,
      status: 'active',
      event: { title: 'City Olympiad', date: '2027-03-01', level: 'regional' },
      organization: { name: 'Demo School' },
    },
    ...overrides,
  };
}

/** Test helper: an organization as the admin sees it; pass fields to override. */
export function makeAdminOrg(overrides: Partial<AdminOrganization> = {}): AdminOrganization {
  return {
    id: '3f6c1a2b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    name: 'Demo Pending School',
    status: 'pending',
    createdAt: '2026-12-04T10:00:00.000Z',
    ...overrides,
  };
}

/** Test helper: a signed-in admin. */
export const adminUser: MeResponse = {
  userId: 'u3',
  role: 'admin',
  locale: 'ru',
  studentId: null,
  organization: null,
  fullName: null,
};
