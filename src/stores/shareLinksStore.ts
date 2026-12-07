import { create } from 'zustand';
import { ApiError } from '../api/http';
import * as shareLinksApi from '../api/shareLinks';
import type { CreateShareLinkRequest, ShareLinkCreatedResponse, StudentShareLink } from '../types/api';

interface ShareLinksState {
  /** null until the first successful load. */
  links: StudentShareLink[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. NETWORK_ERROR. */
  error: string | null;
  load: () => Promise<void>;
  /**
   * Creates a link, then reloads the list. The answer (with the token in `url`) is only
   * returned to the caller and never kept here: the link is shown once (UC-3 A5).
   * Rejects with the ApiError of a failed request.
   */
  create: (body: CreateShareLinkRequest) => Promise<ShareLinkCreatedResponse>;
  /** Revokes a link, then reloads the list. Rejects with the ApiError of a failed request. */
  revoke: (id: string) => Promise<void>;
}

export const useShareLinksStore = create<ShareLinksState>((set, get) => ({
  links: null,
  loading: false,
  error: null,

  load: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    set({ links: null, loading: true, error: null });
    try {
      const { links } = await shareLinksApi.listShareLinks();
      set({ links, loading: false });
    } catch (error) {
      set({ loading: false, error: error instanceof ApiError ? error.code : 'UNKNOWN' });
    }
  },

  create: async (body) => {
    const created = await shareLinksApi.createShareLink(body);
    // The link is saved; a failed reload shows its own error in the list.
    void get().load();
    return created;
  },

  revoke: async (id) => {
    await shareLinksApi.revokeShareLink(id);
    void get().load();
  },
}));
