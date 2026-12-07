import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeAdminChangeRequest, makeOrgChangeRequest } from '../test/changeRequests';
import {
  createChangeRequest,
  getAdminChangeRequests,
  getChangeRequests,
  reviewChangeRequest,
} from './changeRequests';
import { ApiError } from './http';

describe('change requests API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('createChangeRequest sends POST /api/change-requests with the body', async () => {
    const created = makeOrgChangeRequest({ type: 'change_iin' });
    const fetchFn = vi.fn().mockResolvedValue(Response.json(created, { status: 201 }));
    vi.stubGlobal('fetch', fetchFn);
    const body = {
      awardId: 'oa1',
      type: 'change_iin' as const,
      reason: 'Ошибка в ИИН',
      payload: { iin: '000101500017', fullName: 'Иванов Иван', phone: '+77011234567' },
    };

    await expect(createChangeRequest(body)).resolves.toEqual(created);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/change-requests',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });

  it('createChangeRequest rejects with the error code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({ error: { code: 'CHANGE_REQUEST_PENDING', message: 'x' } }, { status: 409 }),
      ),
    );

    await expect(createChangeRequest({ awardId: 'oa1', type: 'revoke', reason: 'r' })).rejects.toMatchObject(
      new ApiError(409, 'CHANGE_REQUEST_PENDING', 'x'),
    );
  });

  it('getChangeRequests reads /api/change-requests', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ changeRequests: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getChangeRequests()).resolves.toEqual({ changeRequests: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/change-requests', expect.any(Object));
  });

  it('getAdminChangeRequests reads /api/admin/change-requests', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ changeRequests: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getAdminChangeRequests()).resolves.toEqual({ changeRequests: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/admin/change-requests', expect.any(Object));
  });

  it('reviewChangeRequest approves without a comment and encodes the id', async () => {
    const reviewed = makeAdminChangeRequest({ status: 'approved' });
    const fetchFn = vi.fn().mockResolvedValue(Response.json(reviewed));
    vi.stubGlobal('fetch', fetchFn);

    await expect(reviewChangeRequest('a/b', 'approve')).resolves.toEqual(reviewed);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/admin/change-requests/a%2Fb',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ decision: 'approve' }) }),
    );
  });

  it('reviewChangeRequest rejects with the comment', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json(makeAdminChangeRequest({ status: 'rejected' })));
    vi.stubGlobal('fetch', fetchFn);

    await reviewChangeRequest('cr1', 'reject', 'Нет оснований');
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/admin/change-requests/cr1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ decision: 'reject', comment: 'Нет оснований' }),
      }),
    );
  });
});
