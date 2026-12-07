import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as changeRequestsApi from '../api/changeRequests';
import { ApiError } from '../api/http';
import { makeOrgChangeRequest } from '../test/changeRequests';
import { useChangeRequestsStore } from './changeRequestsStore';

vi.mock('../api/changeRequests', () => ({
  createChangeRequest: vi.fn(),
  getChangeRequests: vi.fn(),
}));

const older = makeOrgChangeRequest({ id: 'cr1', status: 'rejected', reviewComment: 'Нет оснований' });
const newer = makeOrgChangeRequest({ id: 'cr2' });

describe('changeRequestsStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useChangeRequestsStore.setState({ requests: null, loading: false, error: null });
  });

  it('loadRequests stores the list', async () => {
    vi.mocked(changeRequestsApi.getChangeRequests).mockResolvedValue({ changeRequests: [older] });
    await useChangeRequestsStore.getState().loadRequests();

    expect(useChangeRequestsStore.getState()).toMatchObject({ requests: [older], loading: false, error: null });
  });

  it.each([
    [new ApiError(403, 'ORGANIZATION_NOT_VERIFIED', 'x'), 'ORGANIZATION_NOT_VERIFIED'],
    [new Error('boom'), 'UNKNOWN'],
  ])('loadRequests keeps the error code (%s)', async (error, code) => {
    vi.mocked(changeRequestsApi.getChangeRequests).mockRejectedValue(error);
    await useChangeRequestsStore.getState().loadRequests();

    expect(useChangeRequestsStore.getState()).toMatchObject({ requests: null, loading: false, error: code });
  });

  it('loadRequests drops old data and does not send a second request while one runs', () => {
    vi.mocked(changeRequestsApi.getChangeRequests).mockReturnValue(new Promise(() => undefined));
    useChangeRequestsStore.setState({ requests: [older], error: 'UNKNOWN' });
    void useChangeRequestsStore.getState().loadRequests();
    void useChangeRequestsStore.getState().loadRequests();

    expect(useChangeRequestsStore.getState()).toMatchObject({ requests: null, loading: true, error: null });
    expect(changeRequestsApi.getChangeRequests).toHaveBeenCalledTimes(1);
  });

  it('createRequest puts the new request at the top of the list', async () => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockResolvedValue(newer);
    useChangeRequestsStore.setState({ requests: [older] });
    const body = { awardId: 'oa1', type: 'revoke' as const, reason: 'Ошибка' };

    await expect(useChangeRequestsStore.getState().createRequest(body)).resolves.toEqual(newer);
    expect(changeRequestsApi.createChangeRequest).toHaveBeenCalledWith(body);
    expect(useChangeRequestsStore.getState().requests).toEqual([newer, older]);
  });

  it('createRequest leaves a list that is not loaded as it is', async () => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockResolvedValue(newer);
    await useChangeRequestsStore.getState().createRequest({ awardId: 'oa1', type: 'revoke', reason: 'Ошибка' });

    expect(useChangeRequestsStore.getState().requests).toBeNull();
  });

  it('createRequest rejects with the ApiError and keeps the list', async () => {
    const error = new ApiError(409, 'CHANGE_REQUEST_PENDING', 'x');
    vi.mocked(changeRequestsApi.createChangeRequest).mockRejectedValue(error);
    useChangeRequestsStore.setState({ requests: [older] });

    await expect(
      useChangeRequestsStore.getState().createRequest({ awardId: 'oa1', type: 'revoke', reason: 'Ошибка' }),
    ).rejects.toBe(error);
    expect(useChangeRequestsStore.getState().requests).toEqual([older]);
  });
});
