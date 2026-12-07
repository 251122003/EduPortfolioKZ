import { create } from 'zustand';
import * as adminApi from '../api/admin';
import { ApiError } from '../api/http';
import type { AdminOrganization, OrgStatusName } from '../types/api';

/** What the admin can do with an organization (§9.2). Verify and reinstate both lead to `verified`. */
export type AdminAction = 'verify' | 'reject' | 'suspend' | 'reinstate';

/** Status sent in PATCH /admin/organizations/:id for each action. */
export const actionStatus: Record<AdminAction, OrgStatusName> = {
  verify: 'verified',
  reject: 'rejected',
  suspend: 'suspended',
  reinstate: 'verified',
};

/** Result of the last action, shown above the list. */
export type AdminNotice = { kind: 'done'; action: AdminAction; name: string } | { kind: 'error'; code: string };

/** The action whose request runs now. */
export interface RunningAction {
  id: string;
  action: AdminAction;
}

/** Errors after which the list on the screen is out of date, so it is loaded again. */
const reloadCodes = new Set(['ORGANIZATION_STATUS_CONFLICT', 'NOT_FOUND']);

function codeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : 'UNKNOWN';
}

interface AdminOrganizationsState {
  /** null until the first successful load. */
  organizations: AdminOrganization[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. NETWORK_ERROR or FORBIDDEN. */
  error: string | null;
  /** The status change that runs now; null when none. */
  running: RunningAction | null;
  notice: AdminNotice | null;
  loadOrganizations: () => Promise<void>;
  /** Verifies, rejects, suspends or reinstates an organization (BE-22). Ignored while another change runs. */
  changeStatus: (id: string, action: AdminAction) => Promise<void>;
}

export const useAdminOrganizationsStore = create<AdminOrganizationsState>((set, get) => ({
  organizations: null,
  loading: false,
  error: null,
  running: null,
  notice: null,

  loadOrganizations: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    // The notice stays: a 409 text must survive the reload it causes.
    set({ organizations: null, loading: true, error: null });
    try {
      const { organizations } = await adminApi.getAdminOrganizations();
      set({ organizations, loading: false });
    } catch (error) {
      set({ loading: false, error: codeOf(error) });
    }
  },

  changeStatus: async (id, action) => {
    if (get().running !== null) return;
    set({ running: { id, action }, notice: null });
    try {
      const updated = await adminApi.updateOrganizationStatus(id, actionStatus[action]);
      set((state) => ({
        organizations:
          state.organizations?.map((organization) => (organization.id === updated.id ? updated : organization)) ??
          null,
        notice: { kind: 'done', action, name: updated.name },
        running: null,
      }));
    } catch (error) {
      const code = codeOf(error);
      set({ notice: { kind: 'error', code }, running: null });
      if (reloadCodes.has(code)) void get().loadOrganizations();
    }
  },
}));
