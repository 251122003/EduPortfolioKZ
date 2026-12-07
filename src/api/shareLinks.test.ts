import { afterEach, describe, expect, it, vi } from 'vitest';
import { createShareLink, getVerification, listShareLinks, revokeShareLink } from './shareLinks';

describe('share links API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('createShareLink posts the body to /api/me/share-links', async () => {
    const created = { id: 'l1', url: 'http://localhost:5173/v/abc', expiresAt: '2026-01-01T00:00:00.000Z' };
    const fetchFn = vi.fn().mockResolvedValue(Response.json(created, { status: 201 }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(createShareLink({ awardIds: ['a1'], expiresInDays: 30 })).resolves.toEqual(created);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/me/share-links',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ awardIds: ['a1'], expiresInDays: 30 }) }),
    );
  });

  it('listShareLinks reads /api/me/share-links', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ links: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(listShareLinks()).resolves.toEqual({ links: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/me/share-links', expect.any(Object));
  });

  it('revokeShareLink sends DELETE and resolves on 204', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(revokeShareLink('l1')).resolves.toBeUndefined();
    expect(fetchFn).toHaveBeenCalledWith('/api/me/share-links/l1', expect.objectContaining({ method: 'DELETE' }));
  });

  it('getVerification reads /api/v/:token with the token encoded', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ studentName: 'A', expiresAt: 'x', awards: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await getVerification('a/b');
    expect(fetchFn).toHaveBeenCalledWith('/api/v/a%2Fb', expect.any(Object));
  });
});
