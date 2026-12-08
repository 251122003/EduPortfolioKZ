import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadAwardCertificate, getMyAwards } from './awards';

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

  it('downloadAwardCertificate reads the PDF of one award in the given language', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('%PDF'));
    vi.stubGlobal('fetch', fetchFn);

    await downloadAwardCertificate('award-1', 'kk');
    expect(fetchFn).toHaveBeenCalledWith('/api/me/awards/award-1/certificate.pdf?lang=kk', expect.any(Object));
  });
});
