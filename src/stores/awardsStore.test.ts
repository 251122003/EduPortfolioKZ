import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as awardsApi from '../api/awards';
import { ApiError } from '../api/http';
import { makeAward } from '../test/awards';
import { useAwardsStore } from './awardsStore';

vi.mock('../api/awards', () => ({
  getMyAwards: vi.fn(),
}));

describe('awardsStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAwardsStore.setState({ awards: null, loading: false, error: null });
  });

  it('load stores the awards', async () => {
    const awards = [makeAward()];
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards });
    await useAwardsStore.getState().load();

    expect(useAwardsStore.getState()).toMatchObject({ awards, loading: false, error: null });
  });

  it.each([
    [new ApiError(403, 'FORBIDDEN', 'Forbidden'), 'FORBIDDEN'],
    [new ApiError(0, 'NETWORK_ERROR', 'Network error'), 'NETWORK_ERROR'],
    [new Error('boom'), 'UNKNOWN'],
  ])('load keeps the error code (%s)', async (error, code) => {
    vi.mocked(awardsApi.getMyAwards).mockRejectedValue(error);
    await useAwardsStore.getState().load();

    expect(useAwardsStore.getState()).toMatchObject({ awards: null, loading: false, error: code });
  });

  it('load drops old awards and the old error before the request', () => {
    vi.mocked(awardsApi.getMyAwards).mockReturnValue(new Promise(() => undefined));
    useAwardsStore.setState({ awards: [makeAward()], error: 'UNKNOWN' });
    void useAwardsStore.getState().load();

    expect(useAwardsStore.getState()).toMatchObject({ awards: null, loading: true, error: null });
  });
});
