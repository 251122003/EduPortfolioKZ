import { create } from 'zustand';
import * as awardsApi from '../api/awards';
import { ApiError } from '../api/http';
import type { StudentAward } from '../types/api';

interface AwardsState {
  /** null until the first successful load. */
  awards: StudentAward[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. FORBIDDEN or NETWORK_ERROR. */
  error: string | null;
  load: () => Promise<void>;
}

export const useAwardsStore = create<AwardsState>((set) => ({
  awards: null,
  loading: false,
  error: null,

  load: async () => {
    // Drop old data first, so another user in the same tab never sees it.
    set({ awards: null, loading: true, error: null });
    try {
      const { awards } = await awardsApi.getMyAwards();
      set({ awards, loading: false });
    } catch (error) {
      set({ loading: false, error: error instanceof ApiError ? error.code : 'UNKNOWN' });
    }
  },
}));
