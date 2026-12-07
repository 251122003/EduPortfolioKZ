import { create } from 'zustand';
import * as changeRequestsApi from '../api/changeRequests';
import { ApiError } from '../api/http';
import type { CreateChangeRequestRequest, OrganizationChangeRequest } from '../types/api';

interface ChangeRequestsState {
  /** null until the first successful load. */
  requests: OrganizationChangeRequest[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. ORGANIZATION_NOT_VERIFIED or NETWORK_ERROR. */
  error: string | null;
  loadRequests: () => Promise<void>;
  /**
   * Sends a change request (UC-4 step 1) and puts the answer at the top of the list.
   * Rejects with the ApiError of a failed request. The body (new IIN, phone, name) is not kept.
   */
  createRequest: (body: CreateChangeRequestRequest) => Promise<OrganizationChangeRequest>;
}

export const useChangeRequestsStore = create<ChangeRequestsState>((set, get) => ({
  requests: null,
  loading: false,
  error: null,

  loadRequests: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    set({ requests: null, loading: true, error: null });
    try {
      const { changeRequests } = await changeRequestsApi.getChangeRequests();
      set({ requests: changeRequests, loading: false });
    } catch (error) {
      set({ loading: false, error: error instanceof ApiError ? error.code : 'UNKNOWN' });
    }
  },

  createRequest: async (body) => {
    const created = await changeRequestsApi.createChangeRequest(body);
    // Newest first, like GET /change-requests. A list that is not loaded stays as it is.
    set((state) => ({ requests: state.requests === null ? null : [created, ...state.requests] }));
    return created;
  },
}));
