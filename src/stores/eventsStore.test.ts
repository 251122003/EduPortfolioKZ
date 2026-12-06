import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import * as organizationApi from '../api/organization';
import { makeOrgEvent } from '../test/organization';
import { useEventsStore } from './eventsStore';

vi.mock('../api/organization', () => ({
  getEvents: vi.fn(),
  createEvent: vi.fn(),
}));

const body = { title: 'Олимпиада', date: '2025-04-01', level: 'school', subject: 'Физика' } as const;

describe('eventsStore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useEventsStore.setState({ events: null, loading: false, error: null });
  });

  it('loadEvents stores the events', async () => {
    const events = [makeOrgEvent()];
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events });
    await useEventsStore.getState().loadEvents();

    expect(useEventsStore.getState()).toMatchObject({ events, loading: false, error: null });
  });

  it.each([
    [new ApiError(403, 'ORGANIZATION_NOT_VERIFIED', 'Organization is not verified'), 'ORGANIZATION_NOT_VERIFIED'],
    [new Error('boom'), 'UNKNOWN'],
  ])('loadEvents keeps the error code (%s)', async (error, code) => {
    vi.mocked(organizationApi.getEvents).mockRejectedValue(error);
    await useEventsStore.getState().loadEvents();

    expect(useEventsStore.getState()).toMatchObject({ events: null, loading: false, error: code });
  });

  it('loadEvents does not send a second request while one runs', () => {
    vi.mocked(organizationApi.getEvents).mockReturnValue(new Promise(() => undefined));
    void useEventsStore.getState().loadEvents();
    void useEventsStore.getState().loadEvents();

    expect(organizationApi.getEvents).toHaveBeenCalledTimes(1);
  });

  it('createEvent adds the event to the list in date order', async () => {
    const newer = makeOrgEvent({ id: 'e2', date: '2025-05-01' });
    const older = makeOrgEvent({ id: 'e3', date: '2025-01-01' });
    const created = makeOrgEvent({ id: 'e9', date: '2025-04-01' });
    useEventsStore.setState({ events: [newer, older] });
    vi.mocked(organizationApi.createEvent).mockResolvedValue(created);

    await expect(useEventsStore.getState().createEvent(body)).resolves.toBe(created);
    expect(organizationApi.createEvent).toHaveBeenCalledWith(body);
    expect(useEventsStore.getState().events?.map((event) => event.id)).toEqual(['e2', 'e9', 'e3']);
  });

  it('createEvent leaves a not loaded list alone', async () => {
    vi.mocked(organizationApi.createEvent).mockResolvedValue(makeOrgEvent());
    await useEventsStore.getState().createEvent(body);

    expect(useEventsStore.getState().events).toBeNull();
  });

  it('createEvent passes the API error on', async () => {
    const error = new ApiError(422, 'VALIDATION_ERROR', 'title: Too small');
    vi.mocked(organizationApi.createEvent).mockRejectedValue(error);

    await expect(useEventsStore.getState().createEvent(body)).rejects.toBe(error);
  });
});
