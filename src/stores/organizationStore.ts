import { create } from 'zustand';
import { ApiError } from '../api/http';
import * as organizationApi from '../api/organization';
import type { CreateAwardRequest, OrganizationAward, UpdateAwardRequest } from '../types/api';

interface OrganizationState {
  /** null until the first successful load. */
  awards: OrganizationAward[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. ORGANIZATION_NOT_VERIFIED or NETWORK_ERROR. */
  error: string | null;
  loadAwards: () => Promise<void>;
  /**
   * Issues an award in the event, then reloads the list from the server.
   * Rejects with the ApiError of a failed request; the body (IIN, phone) is not kept.
   */
  issueAward: (eventId: string, body: CreateAwardRequest) => Promise<OrganizationAward>;
  /**
   * Edits an own award (UC-4 A1) and puts the award from the response into the list.
   * Rejects with the ApiError of a failed request; the list is not changed then.
   */
  updateAward: (id: string, body: UpdateAwardRequest) => Promise<OrganizationAward>;
}

export const useOrganizationStore = create<OrganizationState>((set, get) => ({
  awards: null,
  loading: false,
  error: null,

  loadAwards: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    set({ awards: null, loading: true, error: null });
    try {
      const { awards } = await organizationApi.getOrganizationAwards();
      set({ awards, loading: false });
    } catch (error) {
      set({ loading: false, error: error instanceof ApiError ? error.code : 'UNKNOWN' });
    }
  },

  issueAward: async (eventId, body) => {
    const award = await organizationApi.createAward(eventId, body);
    // The award is saved; a failed reload shows its own error in the list.
    void get().loadAwards();
    return award;
  },

  updateAward: async (id, body) => {
    const updated = await organizationApi.updateAward(id, body);
    set((state) => ({
      awards: state.awards?.map((award) => (award.id === updated.id ? updated : award)) ?? null,
    }));
    return updated;
  },
}));
