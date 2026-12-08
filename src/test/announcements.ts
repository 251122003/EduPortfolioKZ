import type { EventAnnouncement } from '../types/api';

/** Test helper: an announcement with every optional field empty; pass fields to override. */
export function makeAnnouncement(overrides: Partial<EventAnnouncement> = {}): EventAnnouncement {
  return {
    id: 'a1',
    title: 'Городская олимпиада',
    date: '2026-03-12',
    level: 'regional',
    subject: 'mathematics',
    description: null,
    registrationUrl: null,
    registrationDeadline: null,
    organization: { name: 'Школа № 1' },
    ...overrides,
  };
}
