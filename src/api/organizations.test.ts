import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './http';
import { getPublicOrganization, getPublicOrganizations } from './organizations';

describe('public organizations API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends GET /api/organizations for the list', async () => {
    const body = { organizations: [{ id: 'o1', name: 'Школа №1', type: 'school' }] };
    const fetchFn = vi.fn().mockResolvedValue(Response.json(body));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getPublicOrganizations()).resolves.toEqual(body);
    expect(fetchFn).toHaveBeenCalledWith('/api/organizations', expect.anything());
  });

  it('sends GET /api/organizations/:id with the id encoded', async () => {
    const organization = {
      id: 'o1',
      name: 'Школа №1',
      type: 'school',
      contact: 'info@school.kz',
      createdAt: '2026-01-10T08:00:00.000Z',
      events: [],
    };
    const fetchFn = vi.fn().mockResolvedValue(Response.json(organization));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getPublicOrganization('a/b')).resolves.toEqual(organization);
    expect(fetchFn).toHaveBeenCalledWith('/api/organizations/a%2Fb', expect.anything());
  });

  it('throws ApiError with the server code', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(Response.json({ error: { code: 'NOT_FOUND', message: 'nope' } }, { status: 404 }));
    vi.stubGlobal('fetch', fetchFn);

    const error: unknown = await getPublicOrganization('o2').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('NOT_FOUND');
    expect((error as ApiError).status).toBe(404);
  });
});
