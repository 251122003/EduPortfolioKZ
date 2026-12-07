import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as changeRequestsApi from '../api/changeRequests';
import { ApiError } from '../api/http';
import { makeAdminChangeRequest } from '../test/changeRequests';
import { useAdminChangeRequestsStore } from './adminChangeRequestsStore';

vi.mock('../api/changeRequests', () => ({
  getAdminChangeRequests: vi.fn(),
  reviewChangeRequest: vi.fn(),
}));

const pending = makeAdminChangeRequest({ id: 'cr1' });
const other = makeAdminChangeRequest({
  id: 'cr2',
  award: { ...makeAdminChangeRequest().award, documentNumber: 'DOC-002' },
});

describe('adminChangeRequestsStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAdminChangeRequestsStore.setState({ requests: null, loading: false, error: null, running: null, notice: null });
  });

  it('loadRequests stores the list', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({ changeRequests: [pending, other] });
    await useAdminChangeRequestsStore.getState().loadRequests();

    expect(useAdminChangeRequestsStore.getState()).toMatchObject({
      requests: [pending, other],
      loading: false,
      error: null,
    });
  });

  it.each([
    [new ApiError(403, 'FORBIDDEN', 'Forbidden'), 'FORBIDDEN'],
    [new Error('boom'), 'UNKNOWN'],
  ])('loadRequests keeps the error code (%s)', async (error, code) => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockRejectedValue(error);
    await useAdminChangeRequestsStore.getState().loadRequests();

    expect(useAdminChangeRequestsStore.getState()).toMatchObject({ requests: null, loading: false, error: code });
  });

  it('loadRequests drops old data and does not send a second request while one runs', () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockReturnValue(new Promise(() => undefined));
    useAdminChangeRequestsStore.setState({ requests: [pending], error: 'UNKNOWN' });
    void useAdminChangeRequestsStore.getState().loadRequests();
    void useAdminChangeRequestsStore.getState().loadRequests();

    expect(useAdminChangeRequestsStore.getState()).toMatchObject({ requests: null, loading: true, error: null });
    expect(changeRequestsApi.getAdminChangeRequests).toHaveBeenCalledTimes(1);
  });

  it('review(approve) replaces the request and shows a notice', async () => {
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockResolvedValue({ ...pending, status: 'approved' });
    useAdminChangeRequestsStore.setState({ requests: [pending, other] });

    await expect(useAdminChangeRequestsStore.getState().review('cr1', 'approve')).resolves.toBe(true);
    expect(changeRequestsApi.reviewChangeRequest).toHaveBeenCalledWith('cr1', 'approve', undefined);
    expect(useAdminChangeRequestsStore.getState()).toMatchObject({
      requests: [{ ...pending, status: 'approved' }, other],
      running: null,
      notice: { kind: 'done', decision: 'approve', documentNumber: 'DOC-001' },
    });
  });

  it('review(reject) sends the comment', async () => {
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockResolvedValue({
      ...pending,
      status: 'rejected',
      reviewComment: 'Нет оснований',
    });
    useAdminChangeRequestsStore.setState({ requests: [pending] });

    await useAdminChangeRequestsStore.getState().review('cr1', 'reject', 'Нет оснований');
    expect(changeRequestsApi.reviewChangeRequest).toHaveBeenCalledWith('cr1', 'reject', 'Нет оснований');
    expect(useAdminChangeRequestsStore.getState().notice).toEqual({
      kind: 'done',
      decision: 'reject',
      documentNumber: 'DOC-001',
    });
  });

  it('review ignores a second call while one runs', async () => {
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockReturnValue(new Promise(() => undefined));
    useAdminChangeRequestsStore.setState({ requests: [pending, other] });
    void useAdminChangeRequestsStore.getState().review('cr1', 'approve');
    await expect(useAdminChangeRequestsStore.getState().review('cr2', 'reject', 'x')).resolves.toBe(false);

    expect(changeRequestsApi.reviewChangeRequest).toHaveBeenCalledTimes(1);
    expect(useAdminChangeRequestsStore.getState().running).toEqual({ id: 'cr1', decision: 'approve' });
  });

  it.each(['CHANGE_REQUEST_STATUS_CONFLICT', 'NOT_FOUND'])('review reloads the list after %s', async (code) => {
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockRejectedValue(new ApiError(409, code, 'x'));
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({
      changeRequests: [{ ...pending, status: 'approved' }],
    });
    useAdminChangeRequestsStore.setState({ requests: [pending] });

    await expect(useAdminChangeRequestsStore.getState().review('cr1', 'approve')).resolves.toBe(false);
    await vi.waitFor(() =>
      expect(useAdminChangeRequestsStore.getState().requests).toEqual([{ ...pending, status: 'approved' }]),
    );
    expect(useAdminChangeRequestsStore.getState()).toMatchObject({ running: null, notice: { kind: 'error', code } });
  });

  it.each(['PARTICIPANT_DATA_MISMATCH', 'SAME_IIN', 'NETWORK_ERROR'])(
    'review keeps the list on %s',
    async (code) => {
      vi.mocked(changeRequestsApi.reviewChangeRequest).mockRejectedValue(new ApiError(409, code, 'x'));
      useAdminChangeRequestsStore.setState({ requests: [pending] });
      await useAdminChangeRequestsStore.getState().review('cr1', 'approve');

      expect(changeRequestsApi.getAdminChangeRequests).not.toHaveBeenCalled();
      expect(useAdminChangeRequestsStore.getState()).toMatchObject({
        requests: [pending],
        running: null,
        notice: { kind: 'error', code },
      });
    },
  );
});
