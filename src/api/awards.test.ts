import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMyAwards } from './awards';

describe('awards API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getMyAwards reads /api/me/awards', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ awards: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getMyAwards()).resolves.toEqual({ awards: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/me/awards', expect.any(Object));
  });
});
