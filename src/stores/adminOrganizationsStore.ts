import { create } from 'zustand';
import * as adminApi from '../api/admin';
import { ApiError } from '../api/http';
import type { AdminOrganization } from '../types/api';

/** Result of the last "verify" click, shown above the list. */
export type AdminNotice = { kind: 'verified'; name: string } | { kind: 'error'; code: string };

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
  /** Id of the organization whose verification request runs; null when none. */
  verifyingId: string | null;
  notice: AdminNotice | null;
  loadOrganizations: () => Promise<void>;
  /** Verifies a pending organization (BE-09). Ignored while another verification runs. */
  verify: (id: string) => Promise<void>;
}

export const useAdminOrganizationsStore = create<AdminOrganizationsState>((set, get) => ({
  organizations: null,
  loading: false,
  error: null,
  verifyingId: null,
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

  verify: async (id) => {
    if (get().verifyingId !== null) return;
    set({ verifyingId: id, notice: null });
    try {
      const updated = await adminApi.verifyOrganization(id);
      set((state) => ({
        organizations:
          state.organizations?.map((organization) => (organization.id === updated.id ? updated : organization)) ??
          null,
        notice: { kind: 'verified', name: updated.name },
        verifyingId: null,
      }));
    } catch (error) {
      const code = codeOf(error);
      set({ notice: { kind: 'error', code }, verifyingId: null });
      if (reloadCodes.has(code)) void get().loadOrganizations();
    }
  },
}));
