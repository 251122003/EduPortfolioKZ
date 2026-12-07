import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrgAward, makeOrgEvent } from '../test/organization';
import { createAward, createEvent, getEvents, getOrganizationAwards, updateAward } from './organization';

describe('organization API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getOrganizationAwards reads /api/awards', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ awards: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getOrganizationAwards()).resolves.toEqual({ awards: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/awards', expect.any(Object));
  });

  it('getEvents reads /api/events', async () => {
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ events: [] }));
    vi.stubGlobal('fetch', fetchFn);

    await expect(getEvents()).resolves.toEqual({ events: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/events', expect.any(Object));
  });

  it('createEvent posts the body to /api/events', async () => {
    const event = makeOrgEvent();
    const fetchFn = vi.fn().mockResolvedValue(Response.json(event, { status: 201 }));
    vi.stubGlobal('fetch', fetchFn);
    const body = { title: 'Олимпиада', date: '2025-04-01', level: 'school', subject: 'physics' } as const;

    await expect(createEvent(body)).resolves.toEqual(event);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/events',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });

  it('createAward posts the body to /api/events/:id/awards with the id encoded', async () => {
    const award = makeOrgAward();
    const fetchFn = vi.fn().mockResolvedValue(Response.json(award, { status: 201 }));
    vi.stubGlobal('fetch', fetchFn);
    const body = {
      iin: '080101500125',
      fullName: 'Петров Пётр',
      phone: '+77012345678',
      type: 'diploma',
      place: null,
      documentNumber: 'DOC-1',
    } as const;

    await expect(createAward('a/b', body)).resolves.toEqual(award);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/events/a%2Fb/awards',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });

  it('updateAward patches /api/awards/:id with the id encoded', async () => {
    const award = makeOrgAward({ status: 'corrected' });
    const fetchFn = vi.fn().mockResolvedValue(Response.json(award));
    vi.stubGlobal('fetch', fetchFn);
    const body = { place: null, eventTitle: 'Олимпиада 2' };

    await expect(updateAward('a/b', body)).resolves.toEqual(award);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/awards/a%2Fb',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify(body) }),
    );
  });
});
