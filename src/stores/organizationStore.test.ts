import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import * as organizationApi from '../api/organization';
import { makeOrgAward } from '../test/organization';
import { useOrganizationStore } from './organizationStore';

vi.mock('../api/organization', () => ({
  getOrganizationAwards: vi.fn(),
}));

describe('organizationStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
  });

  it('loadAwards stores the awards', async () => {
    const awards = [makeOrgAward()];
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards });
    await useOrganizationStore.getState().loadAwards();

    expect(useOrganizationStore.getState()).toMatchObject({ awards, loading: false, error: null });
  });

  it.each([
    [new ApiError(403, 'ORGANIZATION_NOT_VERIFIED', 'Organization is not verified'), 'ORGANIZATION_NOT_VERIFIED'],
    [new ApiError(0, 'NETWORK_ERROR', 'Network error'), 'NETWORK_ERROR'],
    [new Error('boom'), 'UNKNOWN'],
  ])('loadAwards keeps the error code (%s)', async (error, code) => {
    vi.mocked(organizationApi.getOrganizationAwards).mockRejectedValue(error);
    await useOrganizationStore.getState().loadAwards();

    expect(useOrganizationStore.getState()).toMatchObject({ awards: null, loading: false, error: code });
  });

  it('loadAwards drops old awards and the old error before the request', () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockReturnValue(new Promise(() => undefined));
    useOrganizationStore.setState({ awards: [makeOrgAward()], error: 'UNKNOWN' });
    void useOrganizationStore.getState().loadAwards();

    expect(useOrganizationStore.getState()).toMatchObject({ awards: null, loading: true, error: null });
  });

  it('loadAwards does not send a second request while one runs', () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockReturnValue(new Promise(() => undefined));
    void useOrganizationStore.getState().loadAwards();
    void useOrganizationStore.getState().loadAwards();

    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(1);
  });
});
