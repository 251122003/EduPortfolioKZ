import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminApi from '../api/admin';
import { ApiError } from '../api/http';
import { makeAdminOrg } from '../test/admin';
import { useAdminOrganizationsStore } from './adminOrganizationsStore';

vi.mock('../api/admin', () => ({
  getAdminOrganizations: vi.fn(),
  verifyOrganization: vi.fn(),
}));

const pending = makeAdminOrg({ id: 'o1', name: 'Pending School' });
const verified = makeAdminOrg({ id: 'o2', name: 'Verified School', status: 'verified' });

describe('adminOrganizationsStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAdminOrganizationsStore.setState({
      organizations: null,
      loading: false,
      error: null,
      verifyingId: null,
      notice: null,
    });
  });

  it('loadOrganizations stores the list', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: [pending, verified] });
    await useAdminOrganizationsStore.getState().loadOrganizations();

    expect(useAdminOrganizationsStore.getState()).toMatchObject({
      organizations: [pending, verified],
      loading: false,
      error: null,
    });
  });

  it.each([
    [new ApiError(403, 'FORBIDDEN', 'Forbidden'), 'FORBIDDEN'],
    [new ApiError(0, 'NETWORK_ERROR', 'Network error'), 'NETWORK_ERROR'],
    [new Error('boom'), 'UNKNOWN'],
  ])('loadOrganizations keeps the error code (%s)', async (error, code) => {
    vi.mocked(adminApi.getAdminOrganizations).mockRejectedValue(error);
    await useAdminOrganizationsStore.getState().loadOrganizations();

    expect(useAdminOrganizationsStore.getState()).toMatchObject({ organizations: null, loading: false, error: code });
  });

  it('loadOrganizations drops old data and does not send a second request while one runs', () => {
    vi.mocked(adminApi.getAdminOrganizations).mockReturnValue(new Promise(() => undefined));
    useAdminOrganizationsStore.setState({ organizations: [pending], error: 'UNKNOWN' });
    void useAdminOrganizationsStore.getState().loadOrganizations();
    void useAdminOrganizationsStore.getState().loadOrganizations();

    expect(useAdminOrganizationsStore.getState()).toMatchObject({ organizations: null, loading: true, error: null });
    expect(adminApi.getAdminOrganizations).toHaveBeenCalledTimes(1);
  });

  it('verify replaces the organization with the answer and sets the notice', async () => {
    useAdminOrganizationsStore.setState({ organizations: [pending, verified] });
    const answer = { ...pending, status: 'verified' as const };
    vi.mocked(adminApi.verifyOrganization).mockResolvedValue(answer);

    await useAdminOrganizationsStore.getState().verify('o1');

    expect(adminApi.verifyOrganization).toHaveBeenCalledWith('o1');
    expect(useAdminOrganizationsStore.getState()).toMatchObject({
      organizations: [answer, verified],
      notice: { kind: 'verified', name: 'Pending School' },
      verifyingId: null,
    });
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });

  it('verify ignores a second call while one runs', () => {
    vi.mocked(adminApi.verifyOrganization).mockReturnValue(new Promise(() => undefined));
    void useAdminOrganizationsStore.getState().verify('o1');
    void useAdminOrganizationsStore.getState().verify('o1');

    expect(adminApi.verifyOrganization).toHaveBeenCalledTimes(1);
    expect(useAdminOrganizationsStore.getState().verifyingId).toBe('o1');
  });

  it.each([
    [409, 'ORGANIZATION_STATUS_CONFLICT'],
    [404, 'NOT_FOUND'],
  ])('verify with %i keeps the notice and reloads the list', async (status, code) => {
    useAdminOrganizationsStore.setState({ organizations: [pending] });
    vi.mocked(adminApi.verifyOrganization).mockRejectedValue(new ApiError(status, code, 'text'));
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: [verified] });

    await useAdminOrganizationsStore.getState().verify('o1');

    await vi.waitFor(() => expect(useAdminOrganizationsStore.getState().organizations).toEqual([verified]));
    expect(useAdminOrganizationsStore.getState()).toMatchObject({ notice: { kind: 'error', code }, verifyingId: null });
  });

  it('verify with a network error keeps the list and does not reload', async () => {
    useAdminOrganizationsStore.setState({ organizations: [pending] });
    vi.mocked(adminApi.verifyOrganization).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Network error'));

    await useAdminOrganizationsStore.getState().verify('o1');

    expect(useAdminOrganizationsStore.getState()).toMatchObject({
      organizations: [pending],
      notice: { kind: 'error', code: 'NETWORK_ERROR' },
      verifyingId: null,
    });
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });
});
