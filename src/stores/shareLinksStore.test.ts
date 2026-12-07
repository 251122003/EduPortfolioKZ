import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import * as shareLinksApi from '../api/shareLinks';
import { makeShareLink } from '../test/shareLinks';
import { useShareLinksStore } from './shareLinksStore';

vi.mock('../api/shareLinks', () => ({
  createShareLink: vi.fn(),
  listShareLinks: vi.fn(),
  revokeShareLink: vi.fn(),
  getVerification: vi.fn(),
}));

describe('shareLinksStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useShareLinksStore.setState({ links: null, loading: false, error: null });
  });

  it('loads the links', async () => {
    vi.mocked(shareLinksApi.listShareLinks).mockResolvedValue({ links: [makeShareLink()] });

    await useShareLinksStore.getState().load();

    expect(useShareLinksStore.getState()).toMatchObject({ links: [makeShareLink()], loading: false, error: null });
  });

  it('keeps the error code of a failed load', async () => {
    vi.mocked(shareLinksApi.listShareLinks).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Network error'));

    await useShareLinksStore.getState().load();

    expect(useShareLinksStore.getState()).toMatchObject({ links: null, loading: false, error: 'NETWORK_ERROR' });
  });

  it('uses UNKNOWN for an error that is not an ApiError', async () => {
    vi.mocked(shareLinksApi.listShareLinks).mockRejectedValue(new Error('boom'));

    await useShareLinksStore.getState().load();

    expect(useShareLinksStore.getState().error).toBe('UNKNOWN');
  });

  it('sends one request when load is called twice', async () => {
    vi.mocked(shareLinksApi.listShareLinks).mockReturnValue(new Promise(() => undefined));

    void useShareLinksStore.getState().load();
    void useShareLinksStore.getState().load();

    expect(shareLinksApi.listShareLinks).toHaveBeenCalledTimes(1);
  });

  it('create returns the answer, does not keep the url and reloads the list', async () => {
    const created = { id: 'l2', url: 'http://localhost:5173/v/secret', expiresAt: '2026-01-01T00:00:00.000Z' };
    vi.mocked(shareLinksApi.createShareLink).mockResolvedValue(created);
    vi.mocked(shareLinksApi.listShareLinks).mockResolvedValue({ links: [] });

    await expect(useShareLinksStore.getState().create({ awardIds: ['a1'] })).resolves.toEqual(created);

    expect(shareLinksApi.listShareLinks).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(useShareLinksStore.getState())).not.toContain('secret');
  });

  it('revoke calls the API and reloads the list', async () => {
    vi.mocked(shareLinksApi.revokeShareLink).mockResolvedValue(undefined);
    vi.mocked(shareLinksApi.listShareLinks).mockResolvedValue({ links: [] });

    await useShareLinksStore.getState().revoke('l1');

    expect(shareLinksApi.revokeShareLink).toHaveBeenCalledWith('l1');
    expect(shareLinksApi.listShareLinks).toHaveBeenCalledTimes(1);
  });

  it('revoke rejects with the API error and does not reload', async () => {
    vi.mocked(shareLinksApi.revokeShareLink).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'Not found'));

    await expect(useShareLinksStore.getState().revoke('l1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(shareLinksApi.listShareLinks).not.toHaveBeenCalled();
  });
});
