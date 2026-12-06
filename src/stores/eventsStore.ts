import { create } from 'zustand';
import { ApiError } from '../api/http';
import * as organizationApi from '../api/organization';
import type { CreateEventRequest, OrganizationEvent } from '../types/api';

interface EventsState {
  /** null until the first successful load. Newest event date first, as the server sends it. */
  events: OrganizationEvent[] | null;
  loading: boolean;
  /** Error code from the last failed load, e.g. ORGANIZATION_NOT_VERIFIED or NETWORK_ERROR. */
  error: string | null;
  loadEvents: () => Promise<void>;
  /** Creates an event and adds it to the list. Rejects with the ApiError of a failed request. */
  createEvent: (body: CreateEventRequest) => Promise<OrganizationEvent>;
}

/** Newest date first; the new event goes before older ones with the same date. */
function withEvent(events: OrganizationEvent[], event: OrganizationEvent): OrganizationEvent[] {
  return [event, ...events].sort((a, b) => b.date.localeCompare(a.date));
}

export const useEventsStore = create<EventsState>((set, get) => ({
  events: null,
  loading: false,
  error: null,

  loadEvents: async () => {
    // A second call while the first one runs would send the same request twice.
    if (get().loading) return;
    // Drop old data first, so another user in the same tab never sees it.
    set({ events: null, loading: true, error: null });
    try {
      const { events } = await organizationApi.getEvents();
      set({ events, loading: false });
    } catch (error) {
      set({ loading: false, error: error instanceof ApiError ? error.code : 'UNKNOWN' });
    }
  },

  createEvent: async (body) => {
    const event = await organizationApi.createEvent(body);
    const { events } = get();
    // Not loaded yet: the next load brings the event from the server.
    if (events !== null) set({ events: withEvent(events, event) });
    return event;
  },
}));
