import type { StudentAward } from '../types/api';

/** Test helper: a valid award; pass fields to override. */
export function makeAward(overrides: Partial<StudentAward> = {}): StudentAward {
  return {
    id: 'a1',
    type: 'diploma',
    place: 1,
    documentNumber: 'DOC-2025-001',
    status: 'active',
    revokeReason: null,
    event: {
      title: 'Городская олимпиада',
      subject: 'mathematics',
      date: '2025-03-15',
      level: 'regional',
    },
    organization: { id: 'org-1', name: 'Школа № 1', status: 'verified' },
    ...overrides,
  };
}
