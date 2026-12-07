import type { AdminOrganization, MeResponse } from '../types/api';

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
