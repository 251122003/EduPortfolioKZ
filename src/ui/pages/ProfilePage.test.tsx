import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as awardsApi from '../../api/awards';
import { ApiError } from '../../api/http';
import { useAwardsStore } from '../../stores/awardsStore';
import { useSessionStore } from '../../stores/sessionStore';
import { routes } from '../../router';
import { makeAward } from '../../test/awards';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

vi.mock('../../api/awards', () => ({
  getMyAwards: vi.fn(),
}));

// The "share awards" block under the list loads the links (tested in ShareLinksContainer.test.tsx).
vi.mock('../../api/shareLinks', () => ({
  createShareLink: vi.fn(),
  listShareLinks: vi.fn(() => new Promise(() => undefined)),
  revokeShareLink: vi.fn(),
  getVerification: vi.fn(),
}));

function renderProfile(state?: unknown): void {
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname: '/me', state }] });
  render(<RouterProvider router={router} />);
}

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAwardsStore.setState({ awards: null, loading: false, error: null });
    useSessionStore.setState({
      user: { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null },
      checked: true,
      loading: false,
      error: null,
    });
  });

  it('shows loading while the awards are requested', () => {
    vi.mocked(awardsApi.getMyAwards).mockReturnValue(new Promise(() => undefined));
    renderProfile();

    expect(screen.getByRole('heading', { level: 1, name: 'Мои награды' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
  });

  it('shows the summary and the list; corrected counts as valid', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({
      awards: [
        makeAward({ id: 'a1', status: 'active' }),
        makeAward({ id: 'a2', status: 'corrected', place: 2 }),
        makeAward({ id: 'a3', status: 'revoked', type: 'certificate', place: null }),
      ],
    });
    renderProfile();

    const list = await screen.findByRole('list', { name: 'Список наград' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    const summary = screen.getByRole('region', { name: 'Сводка' });
    expect(within(summary).getByText('Всего наград').nextElementSibling).toHaveTextContent('3');
    expect(within(summary).getByText('Действительных').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByRole('article', { name: 'Диплом · 2 место' })).toHaveTextContent('Исправлен');
    expect(screen.getByRole('article', { name: 'Сертификат' })).toHaveTextContent('Отозван');
  });

  it('shows a message when there are no awards', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [] });
    renderProfile();

    expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows an error with a retry button that loads again', async () => {
    vi.mocked(awardsApi.getMyAwards)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce({ awards: [makeAward()] });
    renderProfile();

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('list', { name: 'Список наград' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(awardsApi.getMyAwards).toHaveBeenCalledTimes(2);
  });

  it('"Повторить" sends one request even when clicked twice', async () => {
    vi.mocked(awardsApi.getMyAwards)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockReturnValueOnce(new Promise(() => undefined));
    renderProfile();

    const retry = await screen.findByRole('button', { name: 'Повторить' });
    fireEvent.click(retry);
    fireEvent.click(retry);

    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(awardsApi.getMyAwards).toHaveBeenCalledTimes(2);
  });

  it('tells an organization or admin (403) that this is a student page', async () => {
    vi.mocked(awardsApi.getMyAwards).mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    renderProfile();

    expect(await screen.findByText('Это страница студента')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the guardian consent notice after registration', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [] });
    renderProfile({ guardianConsentRequired: true });

    expect(screen.getByText(/согласие родителя/)).toBeInTheDocument();
    expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
  });

  it('shows no guardian notice when the server stored the consent (false)', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [] });
    renderProfile({ guardianConsentRequired: false });

    expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
    expect(screen.queryByText(/согласие родителя/)).not.toBeInTheDocument();
  });

  it('shows no guardian notice without router state', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [] });
    renderProfile();

    expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
    expect(screen.queryByText(/согласие родителя/)).not.toBeInTheDocument();
  });
});
