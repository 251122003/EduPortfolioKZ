import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminApi from '../api/admin';
import { ApiError } from '../api/http';
import { makeAdminOrg } from '../test/admin';
import { useAdminOrganizationsStore } from './adminOrganizationsStore';

vi.mock('../api/admin', () => ({
  getAdminOrganizations: vi.fn(),
  updateOrganizationStatus: vi.fn(),
}));

const pending = makeAdminOrg({ id: 'o1', name: 'Pending School' });
const verified = makeAdminOrg({ id: 'o2', name: 'Verified School', status: 'verified' });
const suspended = makeAdminOrg({ id: 'o4', name: 'Suspended School', status: 'suspended' });

describe('adminOrganizationsStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAdminOrganizationsStore.setState({
      organizations: null,
      loading: false,
      error: null,
      running: null,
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

  it.each([
    ['verify', pending, 'verified'],
    ['reject', pending, 'rejected'],
    ['suspend', verified, 'suspended'],
    ['reinstate', suspended, 'verified'],
  ] as const)('changeStatus %s sends the status, replaces the organization and sets the notice', async (action, before, status) => {
    useAdminOrganizationsStore.setState({ organizations: [pending, verified, suspended] });
    const answer = { ...before, status };
    vi.mocked(adminApi.updateOrganizationStatus).mockResolvedValue(answer);

    await useAdminOrganizationsStore.getState().changeStatus(before.id, action);

    expect(adminApi.updateOrganizationStatus).toHaveBeenCalledWith(before.id, status);
    const { organizations, notice, running } = useAdminOrganizationsStore.getState();
    expect(organizations).toHaveLength(3);
    expect(organizations?.find((item) => item.id === before.id)).toEqual(answer);
    expect(notice).toEqual({ kind: 'done', action, name: before.name });
    expect(running).toBeNull();
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });

  it('changeStatus ignores a second call while one runs', () => {
    vi.mocked(adminApi.updateOrganizationStatus).mockReturnValue(new Promise(() => undefined));
    void useAdminOrganizationsStore.getState().changeStatus('o1', 'reject');
    void useAdminOrganizationsStore.getState().changeStatus('o2', 'suspend');

    expect(adminApi.updateOrganizationStatus).toHaveBeenCalledTimes(1);
    expect(useAdminOrganizationsStore.getState().running).toEqual({ id: 'o1', action: 'reject' });
  });

  it.each([
    [409, 'ORGANIZATION_STATUS_CONFLICT'],
    [404, 'NOT_FOUND'],
  ])('changeStatus with %i keeps the notice and reloads the list', async (status, code) => {
    useAdminOrganizationsStore.setState({ organizations: [pending] });
    vi.mocked(adminApi.updateOrganizationStatus).mockRejectedValue(new ApiError(status, code, 'text'));
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: [verified] });

    await useAdminOrganizationsStore.getState().changeStatus('o1', 'verify');

    await vi.waitFor(() => expect(useAdminOrganizationsStore.getState().organizations).toEqual([verified]));
    expect(useAdminOrganizationsStore.getState()).toMatchObject({ notice: { kind: 'error', code }, running: null });
  });

  it('changeStatus with a network error keeps the list and does not reload', async () => {
    useAdminOrganizationsStore.setState({ organizations: [pending] });
    vi.mocked(adminApi.updateOrganizationStatus).mockRejectedValue(
      new ApiError(0, 'NETWORK_ERROR', 'Network error'),
    );

    await useAdminOrganizationsStore.getState().changeStatus('o1', 'reject');

    expect(useAdminOrganizationsStore.getState()).toMatchObject({
      organizations: [pending],
      notice: { kind: 'error', code: 'NETWORK_ERROR' },
      running: null,
    });
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });
});
