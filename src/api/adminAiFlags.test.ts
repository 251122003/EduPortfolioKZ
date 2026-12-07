import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeAiFlag } from '../test/admin';
import { getAdminAiFlags, updateAiFlagStatus } from './adminAiFlags';

describe('admin AI flags API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getAdminAiFlags reads /api/admin/ai-flags', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ flags: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getAdminAiFlags()).resolves.toEqual({ flags: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/admin/ai-flags', expect.any(Object));
  });

  it.each(['confirmed', 'dismissed'] as const)(
    'updateAiFlagStatus sends PATCH with status %s and the id encoded',
    async (status) => {
      const flag = makeAiFlag({ status });
      const fetchFn = vi.fn().mockResolvedValue(Response.json(flag));
      vi.stubGlobal('fetch', fetchFn);

      await expect(updateAiFlagStatus('a/b', status)).resolves.toEqual(flag);
      expect(fetchFn).toHaveBeenCalledWith(
        '/api/admin/ai-flags/a%2Fb',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status }) }),
      );
    },
  );
});
