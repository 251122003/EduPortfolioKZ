import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeAdminFact, makePublicFact } from '../test/facts';
import { createFact, deleteFact, getAdminFacts, getCurrentFact, getFacts, updateFact } from './facts';

describe('facts API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getCurrentFact reads /api/facts/current', async () => {
    const fact = makePublicFact();
    const fetchFn = vi.fn().mockResolvedValue(Response.json(fact));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getCurrentFact()).resolves.toEqual(fact);
    expect(fetchFn).toHaveBeenCalledWith('/api/facts/current', expect.any(Object));
  });

  it('getCurrentFact resolves undefined on 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(getCurrentFact()).resolves.toBeUndefined();
  });

  it('getFacts reads /api/facts with the list and the current index', async () => {
    const body = { facts: [makePublicFact()], currentIndex: 0 };
    const fetchFn = vi.fn().mockResolvedValue(Response.json(body));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getFacts()).resolves.toEqual(body);
    expect(fetchFn).toHaveBeenCalledWith('/api/facts', expect.any(Object));
  });

  it('deleteFact sends DELETE with the id encoded and resolves on 204', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(deleteFact('a/b')).resolves.toBeUndefined();
    expect(fetchFn).toHaveBeenCalledWith('/api/admin/facts/a%2Fb', expect.objectContaining({ method: 'DELETE' }));
  });

  it('getAdminFacts reads /api/admin/facts', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ facts: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getAdminFacts()).resolves.toEqual({ facts: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/admin/facts', expect.any(Object));
  });

  it('createFact sends POST with the body', async () => {
    const fact = makeAdminFact();
    const fetchFn = vi.fn().mockResolvedValue(Response.json(fact, { status: 201 }));
    vi.stubGlobal('fetch', fetchFn);
    const body = {
      textRu: fact.textRu,
      textKk: fact.textKk,
      sourceName: fact.sourceName,
      sourceUrl: fact.sourceUrl,
      theme: fact.theme,
    };

    await expect(createFact(body)).resolves.toEqual(fact);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/admin/facts',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });

  it('updateFact sends PATCH with the id encoded', async () => {
    const fact = makeAdminFact({ active: false });
    const fetchFn = vi.fn().mockResolvedValue(Response.json(fact));
    vi.stubGlobal('fetch', fetchFn);

    await expect(updateFact('a/b', { active: false })).resolves.toEqual(fact);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/admin/facts/a%2Fb',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ active: false }),
      }),
    );
  });
});
