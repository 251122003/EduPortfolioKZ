import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeAdminOrg } from '../test/admin';
import { getAdminOrganizations, updateOrganizationStatus } from './admin';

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

  it.each(['verified', 'rejected', 'suspended'] as const)(
    'updateOrganizationStatus sends PATCH with status %s and the id encoded',
    async (status) => {
      const organization = makeAdminOrg({ status });
      const fetchFn = vi.fn().mockResolvedValue(Response.json(organization));
      vi.stubGlobal('fetch', fetchFn);

      await expect(updateOrganizationStatus('a/b', status)).resolves.toEqual(organization);
      expect(fetchFn).toHaveBeenCalledWith(
        '/api/admin/organizations/a%2Fb',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status }) }),
      );
    },
  );
});
