import { create } from 'zustand';
import * as factsApi from '../api/facts';
import { ApiError } from '../api/http';
import type { AdminFact, CreateFactRequest, UpdateFactRequest } from '../types/api';

/** Result of the last change, shown above the list. */
export type FactNotice =
  | { kind: 'done'; action: 'created' | 'updated' | 'enabled' | 'disabled' | 'deleted' }
  | { kind: 'error'; code: string };

function codeOf(error: unknown): string {
  return error instanceof ApiError ? error.code : 'UNKNOWN';
}

interface AdminFactsState {
  /** null until the first successful load. */
  facts: AdminFact[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. NETWORK_ERROR or FORBIDDEN. */
  error: string | null;
  /** Id of the fact whose request runs now, or 'new' for a create; null when none. */
  saving: string | null;
  notice: FactNotice | null;
  loadFacts: () => Promise<void>;
  /** Adds a fact (BE-34). Resolves true on success. Ignored while another request runs. */
  createFact: (body: CreateFactRequest) => Promise<boolean>;
  /** Changes a fact, including on/off. Resolves true on success. Ignored while another request runs. */
  updateFact: (id: string, body: UpdateFactRequest) => Promise<boolean>;
  /** Deletes a fact for good. Resolves true on success. Ignored while another request runs. */
  deleteFact: (id: string) => Promise<boolean>;
}

export const useAdminFactsStore = create<AdminFactsState>((set, get) => ({
  facts: null,
  loading: false,
  error: null,
  saving: null,
  notice: null,

  loadFacts: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    set({ facts: null, loading: true, error: null });
    try {
      const { facts } = await factsApi.getAdminFacts();
      set({ facts, loading: false });
    } catch (error) {
      set({ loading: false, error: codeOf(error) });
    }
  },

  createFact: async (body) => {
    if (get().saving !== null) return false;
    set({ saving: 'new', notice: null });
    try {
      const created = await factsApi.createFact(body);
      set((state) => ({
        facts: state.facts === null ? [created] : [created, ...state.facts],
        notice: { kind: 'done', action: 'created' },
        saving: null,
      }));
      return true;
    } catch (error) {
      set({ notice: { kind: 'error', code: codeOf(error) }, saving: null });
      return false;
    }
  },

  updateFact: async (id, body) => {
    if (get().saving !== null) return false;
    set({ saving: id, notice: null });
    const onlyActive = Object.keys(body).length === 1 && body.active !== undefined;
    try {
      const updated = await factsApi.updateFact(id, body);
      const action = onlyActive ? (updated.active ? 'enabled' : 'disabled') : 'updated';
      set((state) => ({
        facts: state.facts?.map((fact) => (fact.id === updated.id ? updated : fact)) ?? null,
        notice: { kind: 'done', action },
        saving: null,
      }));
      return true;
    } catch (error) {
      const code = codeOf(error);
      set({ notice: { kind: 'error', code }, saving: null });
      // The list on the screen is out of date.
      if (code === 'NOT_FOUND') void get().loadFacts();
      return false;
    }
  },

  deleteFact: async (id) => {
    // A second click while the first request runs would send DELETE twice.
    if (get().saving !== null) return false;
    set({ saving: id, notice: null });
    try {
      await factsApi.deleteFact(id);
      set((state) => ({
        facts: state.facts?.filter((fact) => fact.id !== id) ?? null,
        notice: { kind: 'done', action: 'deleted' },
        saving: null,
      }));
      return true;
    } catch (error) {
      const code = codeOf(error);
      set({ notice: { kind: 'error', code }, saving: null });
      if (code === 'NOT_FOUND') void get().loadFacts();
      return false;
    }
  },
}));
