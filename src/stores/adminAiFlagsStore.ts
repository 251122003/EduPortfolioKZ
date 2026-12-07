import { create } from 'zustand';
import * as aiFlagsApi from '../api/adminAiFlags';
import { ApiError } from '../api/http';
import type { AdminAiFlag, AiFlagDecisionName } from '../types/api';

/** Result of the last decision, shown above the list. */
export type AiFlagNotice =
  | { kind: 'done'; status: AiFlagDecisionName; documentNumber: string }
  | { kind: 'error'; code: string };

/** The decision whose request runs now. */
export interface RunningReview {
  id: string;
  status: AiFlagDecisionName;
}

/** Errors after which the list on the screen is out of date, so it is loaded again. */
const reloadCodes = new Set(['AI_FLAG_STATUS_CONFLICT', 'NOT_FOUND']);

function codeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : 'UNKNOWN';
}

interface AdminAiFlagsState {
  /** null until the first successful load. */
  flags: AdminAiFlag[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. NETWORK_ERROR or FORBIDDEN. */
  error: string | null;
  /** The decision that runs now; null when none. */
  running: RunningReview | null;
  notice: AiFlagNotice | null;
  loadFlags: () => Promise<void>;
  /** Confirms or dismisses an open flag (BE-28). Ignored while another decision runs. */
  review: (id: string, status: AiFlagDecisionName) => Promise<void>;
}

export const useAdminAiFlagsStore = create<AdminAiFlagsState>((set, get) => ({
  flags: null,
  loading: false,
  error: null,
  running: null,
  notice: null,

  loadFlags: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    // The notice stays: a 409 text must survive the reload it causes.
    set({ flags: null, loading: true, error: null });
    try {
      const { flags } = await aiFlagsApi.getAdminAiFlags();
      set({ flags, loading: false });
    } catch (error) {
      set({ loading: false, error: codeOf(error) });
    }
  },

  review: async (id, status) => {
    if (get().running !== null) return;
    set({ running: { id, status }, notice: null });
    try {
      const updated = await aiFlagsApi.updateAiFlagStatus(id, status);
      set((state) => ({
        flags: state.flags?.map((flag) => (flag.id === updated.id ? updated : flag)) ?? null,
        notice: { kind: 'done', status, documentNumber: updated.award.documentNumber },
        running: null,
      }));
    } catch (error) {
      const code = codeOf(error);
      set({ notice: { kind: 'error', code }, running: null });
      if (reloadCodes.has(code)) void get().loadFlags();
    }
  },
}));
