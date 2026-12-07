import { create } from 'zustand';
import * as changeRequestsApi from '../api/changeRequests';
import { ApiError } from '../api/http';
import type { AdminChangeRequest, ChangeRequestDecisionName } from '../types/api';

/** Result of the last decision, shown above the list. */
export type ChangeRequestNotice =
  | { kind: 'done'; decision: ChangeRequestDecisionName; documentNumber: string }
  | { kind: 'error'; code: string };

/** The decision whose request runs now. */
export interface RunningDecision {
  id: string;
  decision: ChangeRequestDecisionName;
}

/** Errors after which the list on the screen is out of date, so it is loaded again. */
const reloadCodes = new Set(['CHANGE_REQUEST_STATUS_CONFLICT', 'NOT_FOUND']);

function codeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : 'UNKNOWN';
}

interface AdminChangeRequestsState {
  /** null until the first successful load. */
  requests: AdminChangeRequest[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. NETWORK_ERROR or FORBIDDEN. */
  error: string | null;
  /** The decision that runs now; null when none. */
  running: RunningDecision | null;
  notice: ChangeRequestNotice | null;
  loadRequests: () => Promise<void>;
  /**
   * Approves or rejects a pending request (BE-26). Ignored while another decision runs.
   * Resolves true when the decision was saved.
   */
  review: (id: string, decision: ChangeRequestDecisionName, comment?: string) => Promise<boolean>;
}

export const useAdminChangeRequestsStore = create<AdminChangeRequestsState>((set, get) => ({
  requests: null,
  loading: false,
  error: null,
  running: null,
  notice: null,

  loadRequests: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    // The notice stays: a 409 text must survive the reload it causes.
    set({ requests: null, loading: true, error: null });
    try {
      const { changeRequests } = await changeRequestsApi.getAdminChangeRequests();
      set({ requests: changeRequests, loading: false });
    } catch (error) {
      set({ loading: false, error: codeOf(error) });
    }
  },

  review: async (id, decision, comment) => {
    if (get().running !== null) return false;
    set({ running: { id, decision }, notice: null });
    try {
      const updated = await changeRequestsApi.reviewChangeRequest(id, decision, comment);
      set((state) => ({
        requests: state.requests?.map((item) => (item.id === updated.id ? updated : item)) ?? null,
        notice: { kind: 'done', decision, documentNumber: updated.award.documentNumber },
        running: null,
      }));
      return true;
    } catch (error) {
      const code = codeOf(error);
      // SAME_IIN and PARTICIPANT_DATA_MISMATCH on approve keep the request pending: only the text is shown.
      set({ notice: { kind: 'error', code }, running: null });
      if (reloadCodes.has(code)) void get().loadRequests();
      return false;
    }
  },
}));
