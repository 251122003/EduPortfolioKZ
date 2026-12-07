import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import * as organizationApi from '../api/organization';
import { makeOrgAward } from '../test/organization';
import { useOrganizationStore } from './organizationStore';

vi.mock('../api/organization', () => ({
  getOrganizationAwards: vi.fn(),
  createAward: vi.fn(),
  updateAward: vi.fn(),
}));

const awardBody = {
  iin: '000101500017',
  fullName: 'Иванов Иван',
  phone: '+77011234567',
  type: 'diploma',
  place: 1,
  documentNumber: 'DOC-1',
} as const;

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

  it('issueAward sends the award and reloads the list', async () => {
    const award = makeOrgAward({ id: 'new' });
    vi.mocked(organizationApi.createAward).mockResolvedValue(award);
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards: [award] });

    await expect(useOrganizationStore.getState().issueAward('e1', awardBody)).resolves.toBe(award);

    expect(organizationApi.createAward).toHaveBeenCalledWith('e1', awardBody);
    await vi.waitFor(() => expect(useOrganizationStore.getState().awards).toEqual([award]));
  });

  it('issueAward passes the API error on and does not reload', async () => {
    const error = new ApiError(409, 'AWARD_EXISTS', 'exists');
    vi.mocked(organizationApi.createAward).mockRejectedValue(error);

    await expect(useOrganizationStore.getState().issueAward('e1', awardBody)).rejects.toBe(error);
    expect(organizationApi.getOrganizationAwards).not.toHaveBeenCalled();
  });

  it('updateAward sends the changes and puts the award from the response into the list', async () => {
    const other = makeOrgAward({ id: 'a2' });
    useOrganizationStore.setState({ awards: [makeOrgAward({ id: 'a1' }), other] });
    const updated = makeOrgAward({ id: 'a1', status: 'corrected', place: null });
    vi.mocked(organizationApi.updateAward).mockResolvedValue(updated);

    await expect(useOrganizationStore.getState().updateAward('a1', { place: null })).resolves.toBe(updated);

    expect(organizationApi.updateAward).toHaveBeenCalledWith('a1', { place: null });
    expect(useOrganizationStore.getState().awards).toEqual([updated, other]);
    expect(organizationApi.getOrganizationAwards).not.toHaveBeenCalled();
  });

  it('updateAward keeps a list that is not loaded', async () => {
    vi.mocked(organizationApi.updateAward).mockResolvedValue(makeOrgAward());
    await useOrganizationStore.getState().updateAward('oa1', { place: 2 });

    expect(useOrganizationStore.getState().awards).toBeNull();
  });

  it('updateAward passes the API error on and keeps the list', async () => {
    const awards = [makeOrgAward()];
    useOrganizationStore.setState({ awards });
    const error = new ApiError(409, 'AWARD_REVOKED', 'revoked');
    vi.mocked(organizationApi.updateAward).mockRejectedValue(error);

    await expect(useOrganizationStore.getState().updateAward('oa1', { place: 2 })).rejects.toBe(error);
    expect(useOrganizationStore.getState().awards).toBe(awards);
  });
});
