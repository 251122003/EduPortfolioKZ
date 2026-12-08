import type { AdminFact, PublicFact } from '../types/api';

/** Test helper: the public fact of the week; pass fields to override. */
export function makePublicFact(overrides: Partial<PublicFact> = {}): PublicFact {
  return {
    textRu: 'Луи Брайль придумал шрифт для незрячих в 1824 году.',
    textKk: 'Луи Брайль зағип жандарға арналған жазуды 1824 жылы ойлап тапты.',
    sourceName: 'Britannica Kids',
    sourceUrl: 'https://kids.britannica.com/students/article/Braille/273326',
    theme: 'history',
    ...overrides,
  };
}

/** Test helper: a fact as the admin sees it; pass fields to override. */
export function makeAdminFact(overrides: Partial<AdminFact> = {}): AdminFact {
  return {
    ...makePublicFact(),
    id: 'fact-1',
    active: true,
    createdAt: '2026-12-08T08:00:00.000Z',
    ...overrides,
  };
}
