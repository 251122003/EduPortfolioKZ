import type { FactsClock } from './facts.clock.js';
import type { ActiveFactRow, FactsRepository } from './facts.repository.js';
import { FactsService } from './facts.service.js';

function fact(id: string, createdAt: string): ActiveFactRow {
  return {
    id,
    textRu: `ru ${id}`,
    textKk: `kk ${id}`,
    sourceName: `source ${id}`,
    sourceUrl: `https://example.org/${id}`,
    theme: 'science',
    createdAt: new Date(createdAt),
  };
}

describe('FactsService', () => {
  const repository = { findActive: vi.fn() };
  const clock: FactsClock = { now: vi.fn(() => new Date('2026-12-08T10:00:00Z')) }; // ISO week 50
  const service = new FactsService(repository as unknown as FactsRepository, clock);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when there is no active fact', async () => {
    repository.findActive.mockResolvedValue([]);
    await expect(service.getCurrent()).resolves.toBeNull();
  });

  it('picks the fact by ISO week mod count and returns it without id or dates', async () => {
    repository.findActive.mockResolvedValue([
      fact('a', '2026-01-01T00:00:00Z'),
      fact('b', '2026-01-02T00:00:00Z'),
      fact('c', '2026-01-03T00:00:00Z'),
    ]);
    // 50 % 3 = 2 -> c
    await expect(service.getCurrent()).resolves.toEqual({
      textRu: 'ru c',
      textKk: 'kk c',
      sourceName: 'source c',
      sourceUrl: 'https://example.org/c',
      theme: 'science',
    });
  });
});
