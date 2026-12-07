import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as aiFlagsApi from '../api/adminAiFlags';
import { ApiError } from '../api/http';
import { makeAiFlag } from '../test/admin';
import { useAdminAiFlagsStore } from './adminAiFlagsStore';

vi.mock('../api/adminAiFlags', () => ({
  getAdminAiFlags: vi.fn(),
  updateAiFlagStatus: vi.fn(),
}));

const open = makeAiFlag({ id: 'f1' });
const other = makeAiFlag({ id: 'f2', award: { ...makeAiFlag().award, documentNumber: 'DOC-002' } });

describe('adminAiFlagsStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAdminAiFlagsStore.setState({ flags: null, loading: false, error: null, running: null, notice: null });
  });

  it('loadFlags stores the list', async () => {
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockResolvedValue({ flags: [open, other] });
    await useAdminAiFlagsStore.getState().loadFlags();

    expect(useAdminAiFlagsStore.getState()).toMatchObject({ flags: [open, other], loading: false, error: null });
  });

  it.each([
    [new ApiError(403, 'FORBIDDEN', 'Forbidden'), 'FORBIDDEN'],
    [new ApiError(0, 'NETWORK_ERROR', 'Network error'), 'NETWORK_ERROR'],
    [new Error('boom'), 'UNKNOWN'],
  ])('loadFlags keeps the error code (%s)', async (error, code) => {
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockRejectedValue(error);
    await useAdminAiFlagsStore.getState().loadFlags();

    expect(useAdminAiFlagsStore.getState()).toMatchObject({ flags: null, loading: false, error: code });
  });

  it('loadFlags drops old data and does not send a second request while one runs', () => {
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockReturnValue(new Promise(() => undefined));
    useAdminAiFlagsStore.setState({ flags: [open], error: 'UNKNOWN' });
    void useAdminAiFlagsStore.getState().loadFlags();
    void useAdminAiFlagsStore.getState().loadFlags();

    expect(useAdminAiFlagsStore.getState()).toMatchObject({ flags: null, loading: true, error: null });
    expect(aiFlagsApi.getAdminAiFlags).toHaveBeenCalledTimes(1);
  });

  it.each(['confirmed', 'dismissed'] as const)('review(%s) replaces the flag and shows a notice', async (status) => {
    vi.mocked(aiFlagsApi.updateAiFlagStatus).mockResolvedValue({ ...open, status });
    useAdminAiFlagsStore.setState({ flags: [open, other] });
    await useAdminAiFlagsStore.getState().review('f1', status);

    expect(aiFlagsApi.updateAiFlagStatus).toHaveBeenCalledWith('f1', status);
    expect(useAdminAiFlagsStore.getState()).toMatchObject({
      flags: [{ ...open, status }, other],
      running: null,
      notice: { kind: 'done', status, documentNumber: 'DOC-001' },
    });
  });

  it('review ignores a second call while one runs', () => {
    vi.mocked(aiFlagsApi.updateAiFlagStatus).mockReturnValue(new Promise(() => undefined));
    useAdminAiFlagsStore.setState({ flags: [open, other] });
    void useAdminAiFlagsStore.getState().review('f1', 'confirmed');
    void useAdminAiFlagsStore.getState().review('f1', 'confirmed');
    void useAdminAiFlagsStore.getState().review('f2', 'dismissed');

    expect(aiFlagsApi.updateAiFlagStatus).toHaveBeenCalledTimes(1);
    expect(useAdminAiFlagsStore.getState().running).toEqual({ id: 'f1', status: 'confirmed' });
  });

  it.each(['AI_FLAG_STATUS_CONFLICT', 'NOT_FOUND'])('review reloads the list after %s', async (code) => {
    vi.mocked(aiFlagsApi.updateAiFlagStatus).mockRejectedValue(new ApiError(409, code, 'x'));
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockResolvedValue({ flags: [{ ...open, status: 'dismissed' }] });
    useAdminAiFlagsStore.setState({ flags: [open] });
    await useAdminAiFlagsStore.getState().review('f1', 'confirmed');

    await vi.waitFor(() => expect(useAdminAiFlagsStore.getState().flags).toEqual([{ ...open, status: 'dismissed' }]));
    expect(useAdminAiFlagsStore.getState()).toMatchObject({ running: null, notice: { kind: 'error', code } });
  });

  it('review keeps the list on another error', async () => {
    vi.mocked(aiFlagsApi.updateAiFlagStatus).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'));
    useAdminAiFlagsStore.setState({ flags: [open] });
    await useAdminAiFlagsStore.getState().review('f1', 'dismissed');

    expect(aiFlagsApi.getAdminAiFlags).not.toHaveBeenCalled();
    expect(useAdminAiFlagsStore.getState()).toMatchObject({
      flags: [open],
      running: null,
      notice: { kind: 'error', code: 'NETWORK_ERROR' },
    });
  });
});
