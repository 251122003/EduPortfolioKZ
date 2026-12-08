import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeAnnouncement } from '../test/announcements';
import { getAnnouncements } from './announcements';

describe('announcements API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getAnnouncements reads /api/announcements and returns the server order', async () => {
    const body = {
      announcements: [makeAnnouncement({ id: 'a2' }), makeAnnouncement({ id: 'a1' })],
    };
    const fetchFn = vi.fn().mockResolvedValue(Response.json(body));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getAnnouncements()).resolves.toEqual(body);
    expect(fetchFn).toHaveBeenCalledWith('/api/announcements', expect.any(Object));
  });
});
