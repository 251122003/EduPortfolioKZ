import type { Response } from 'express';
import { FactsController } from './facts.controller.js';
import type { FactsService } from './facts.service.js';
import type { PublicFact } from './facts.types.js';

describe('FactsController', () => {
  const facts = { getCurrent: vi.fn(), listAll: vi.fn() };
  const controller = new FactsController(facts as unknown as FactsService);
  const res = { status: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('answers 204 with no body when there is no fact', async () => {
    facts.getCurrent.mockResolvedValue(null);
    await expect(controller.current(res as unknown as Response)).resolves.toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it('returns the fact and keeps the default 200', async () => {
    const fact: PublicFact = {
      textRu: 'ru',
      textKk: 'kk',
      sourceName: 'UN',
      sourceUrl: 'https://un.org',
      theme: 'world',
    };
    facts.getCurrent.mockResolvedValue(fact);
    await expect(controller.current(res as unknown as Response)).resolves.toEqual(fact);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('lists every active fact with the index of the fact of the week', async () => {
    const response = { facts: [], currentIndex: 0 };
    facts.listAll.mockResolvedValue(response);
    await expect(controller.list()).resolves.toBe(response);
  });
});
