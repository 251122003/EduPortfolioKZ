import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeAdminOrg } from '../test/admin';
import { getAdminOrganizations, verifyOrganization } from './admin';

describe('admin API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getAdminOrganizations reads /api/admin/organizations', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ organizations: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getAdminOrganizations()).resolves.toEqual({ organizations: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/admin/organizations', expect.any(Object));
  });

  it('verifyOrganization sends PATCH with status verified and the id encoded', async () => {
    const organization = makeAdminOrg({ status: 'verified' });
    const fetchFn = vi.fn().mockResolvedValue(Response.json(organization));
    vi.stubGlobal('fetch', fetchFn);

    await expect(verifyOrganization('a/b')).resolves.toEqual(organization);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/admin/organizations/a%2Fb',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'verified' }) }),
    );
  });
});
