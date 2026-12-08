import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http';
import * as organizationsApi from '../../api/organizations';
import { routes } from '../../router';
import { useLanguageStore } from '../../stores/languageStore';
import { useSessionStore } from '../../stores/sessionStore';
import type { PublicOrganization } from '../../types/api';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

vi.mock('../../api/organizations', () => ({
  getPublicOrganization: vi.fn(),
}));

const ORG_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

function makeOrganization(overrides: Partial<PublicOrganization> = {}): PublicOrganization {
  return {
    id: ORG_ID,
    name: 'Центр олимпиад Болашақ',
    type: 'organizer',
    contact: 'info@bolashak.kz',
    createdAt: '2026-01-10T08:00:00.000Z',
    events: [
      { title: 'Областная олимпиада', subject: 'mathematics', date: '2026-04-20', level: 'regional' },
      { title: 'Школьный турнир', subject: 'physics', date: '2025-03-01', level: 'school' },
    ],
    ...overrides,
  };
}

function renderPage(id = ORG_ID): void {
  const router = createMemoryRouter(routes, { initialEntries: [`/organizations/${id}`] });
  render(<RouterProvider router={router} />);
}

describe('PublicOrganizationPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
    // A visitor has no account.
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('shows loading while the organization is requested', () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockReturnValue(new Promise(() => undefined));
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Организация' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
  });

  it('shows the name, initials, type, contact and events without a session', async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(makeOrganization());
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Центр олимпиад Болашақ' })).toBeInTheDocument();
    expect(organizationsApi.getPublicOrganization).toHaveBeenCalledWith(ORG_ID);
    expect(screen.getByText('ЦО')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Организатор мероприятий')).toBeInTheDocument();
    expect(screen.getByText('info@bolashak.kz')).toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'События' });
    const items = within(list).getAllByRole('article');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAccessibleName('Областная олимпиада');
    expect(items[0]).toHaveTextContent('Математика');
    expect(items[0]).toHaveTextContent('Областной');
    expect(items[0]).toHaveTextContent('20.04.2026');
    expect(items[1]).toHaveAccessibleName('Школьный турнир');
  });

  it('shows the texts in Kazakh', async () => {
    useLanguageStore.setState({ language: 'kk' });
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(makeOrganization({ events: [] }));
    renderPage();

    expect(await screen.findByText('Әзірге іс-шаралар жоқ')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Іс-шаралар' })).toBeInTheDocument();
  });

  it('says so when the organization has no events', async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(makeOrganization({ events: [] }));
    renderPage();

    expect(await screen.findByText('Событий пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'События' })).not.toBeInTheDocument();
  });

  it.each([
    ['NOT_FOUND', 404],
    ['VALIDATION_ERROR', 422],
  ])('%s shows "Организация не найдена" without a retry', async (code, status) => {
    vi.mocked(organizationsApi.getPublicOrganization).mockRejectedValue(new ApiError(status, code, 'msg'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Организация не найдена');
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
  });

  it('shows an error with "Повторить" that loads again', async () => {
    vi.mocked(organizationsApi.getPublicOrganization)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce(makeOrganization());
    renderPage();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('alert')).not.toHaveTextContent('Network error');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Центр олимпиад Болашақ' })).toBeInTheDocument();
    expect(organizationsApi.getPublicOrganization).toHaveBeenCalledTimes(2);
  });
});
