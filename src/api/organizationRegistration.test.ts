import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RegisterOrganizationRequest } from '../types/api';
import { ApiError } from './http';
import { registerOrganization } from './organizationRegistration';

const body: RegisterOrganizationRequest = {
  name: 'Школа №1',
  bin: '123456789012',
  type: 'school',
  contact: 'Директор Иванова А.',
  email: 'staff@school.kz',
  password: 'secret123',
};

describe('organization registration API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends POST /api/organizations with the body', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ id: 'o1', status: 'pending' }, { status: 201 }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(registerOrganization(body)).resolves.toEqual({ id: 'o1', status: 'pending' });
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/organizations',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });

  it('throws ApiError with the server code', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: { code: 'ORGANIZATION_BIN_EXISTS', message: 'exists' } }, { status: 409 }),
      );
    vi.stubGlobal('fetch', fetchFn);

    const error: unknown = await registerOrganization(body).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'ORGANIZATION_BIN_EXISTS' });
  });
});
