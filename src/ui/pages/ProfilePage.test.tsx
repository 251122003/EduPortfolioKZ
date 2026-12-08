import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../../api/auth';
import * as awardsApi from '../../api/awards';
import { ApiError } from '../../api/http';
import { kk } from '../../i18n/kk';
import { useAwardsStore } from '../../stores/awardsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { useSessionStore } from '../../stores/sessionStore';
import { routes } from '../../router';
import { makeAward } from '../../test/awards';
import type { MeResponse, StudentAward } from '../../types/api';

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
  // The PDF button itself is tested in DownloadCertificateButton.test.tsx.
  downloadAwardCertificate: vi.fn(),
}));

// The "share awards" block under the list loads the links (tested in ShareLinksContainer.test.tsx).
vi.mock('../../api/shareLinks', () => ({
  createShareLink: vi.fn(),
  listShareLinks: vi.fn(() => new Promise(() => undefined)),
  revokeShareLink: vi.fn(),
  getVerification: vi.fn(),
}));

const STUDENT_NAME = 'Сейтқали Аружан';

function renderProfile(state?: unknown): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname: '/me', state }] });
  render(<RouterProvider router={router} />);
  return router;
}

function signInStudent(fullName: string | null): void {
  useSessionStore.setState({
    user: { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName },
  });
}

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    useLanguageStore.getState().setLanguage('ru');
    useAwardsStore.setState({ awards: null, loading: false, error: null });
    useSessionStore.setState({
      user: { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName: null },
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

  it('offers "Download PDF" on every award except a revoked one', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({
      awards: [
        makeAward({ id: 'a1', status: 'active' }),
        makeAward({ id: 'a2', status: 'corrected', place: 2 }),
        makeAward({ id: 'a3', status: 'revoked', type: 'certificate', place: null }),
      ],
    });
    renderProfile();

    const active = await screen.findByRole('article', { name: 'Диплом · 1 место' });
    const corrected = screen.getByRole('article', { name: 'Диплом · 2 место' });
    const revoked = screen.getByRole('article', { name: 'Сертификат' });
    expect(within(active).getByRole('button', { name: 'Скачать PDF' })).toBeEnabled();
    expect(within(corrected).getByRole('button', { name: 'Скачать PDF' })).toBeEnabled();
    expect(within(revoked).queryByRole('button', { name: 'Скачать PDF' })).not.toBeInTheDocument();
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

  describe('student name (FR-12)', () => {
    it('shows the name from the session under the title while the awards load', () => {
      signInStudent(STUDENT_NAME);
      vi.mocked(awardsApi.getMyAwards).mockReturnValue(new Promise(() => undefined));
      renderProfile();

      const title = screen.getByRole('heading', { level: 1, name: 'Мои награды' });
      expect(title.parentElement).toHaveTextContent(STUDENT_NAME);
      expect(screen.getByText(STUDENT_NAME)).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    });

    it('keeps the name next to the loaded awards', async () => {
      signInStudent(STUDENT_NAME);
      vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [makeAward()] });
      renderProfile();

      expect(await screen.findByRole('list', { name: 'Список наград' })).toBeInTheDocument();
      expect(screen.getByText(STUDENT_NAME)).toBeInTheDocument();
    });

    it('shows no name line when the session has none, and the page works as before', async () => {
      signInStudent(null);
      vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [makeAward()] });
      renderProfile();

      const title = screen.getByRole('heading', { level: 1, name: 'Мои награды' });
      expect(title.parentElement?.querySelector('p')).toBeNull();
      expect(await screen.findByRole('list', { name: 'Список наград' })).toBeInTheDocument();
    });

    it('works with an old session that has no fullName field at all', async () => {
      const oldSession: unknown = {
        userId: 'u1',
        role: 'student',
        locale: 'ru',
        studentId: 's1',
        organization: null,
      };
      useSessionStore.setState({ user: oldSession as MeResponse });
      vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [] });
      renderProfile();

      expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
      const title = screen.getByRole('heading', { level: 1, name: 'Мои награды' });
      expect(title.parentElement?.querySelector('p')).toBeNull();
    });

    it('never puts the name into router state or localStorage', async () => {
      signInStudent(STUDENT_NAME);
      vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [makeAward()] });
      const router = renderProfile();
      await screen.findByRole('list', { name: 'Список наград' });
      fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));

      expect(JSON.stringify(router.state.location.state ?? null)).not.toContain(STUDENT_NAME);
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i) ?? '';
        expect(key).not.toContain(STUDENT_NAME);
        expect(localStorage.getItem(key) ?? '').not.toContain(STUDENT_NAME);
      }
    });

    it('keeps the page and the name after switching to Kazakh', async () => {
      signInStudent(STUDENT_NAME);
      vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [makeAward()] });
      renderProfile();
      await screen.findByRole('list', { name: 'Список наград' });

      fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));

      expect(screen.getByRole('heading', { level: 1, name: kk.awards.title })).toBeInTheDocument();
      expect(screen.getByText(STUDENT_NAME)).toBeInTheDocument();
      expect(screen.getByRole('list', { name: kk.awards.listLabel })).toBeInTheDocument();
    });
  });

  it('never shows the awards of the previous student to the next one in the same tab', async () => {
    vi.mocked(authApi.logout).mockResolvedValue(undefined);
    vi.mocked(awardsApi.getMyAwards).mockResolvedValueOnce({
      awards: [makeAward({ id: 'a-A', documentNumber: 'DOC-A' })],
    });
    const router = renderProfile();
    expect(await screen.findByText('DOC-A')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    // Wait for the DOM too: the router state changes before React renders the home page.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Все дипломы и сертификаты студента в одном месте' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Мои награды' })).not.toBeInTheDocument();
    expect(screen.queryByText('DOC-A')).not.toBeInTheDocument();

    let resolve: (value: { awards: StudentAward[] }) => void = () => undefined;
    vi.mocked(awardsApi.getMyAwards).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    act(() => {
      useSessionStore.setState({
        user: { userId: 'u2', role: 'student', locale: 'ru', studentId: 's2', organization: null, fullName: null },
      });
    });
    await act(async () => {
      await router.navigate('/me');
    });

    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    expect(screen.queryByText('DOC-A')).not.toBeInTheDocument();
    expect(awardsApi.getMyAwards).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolve({ awards: [makeAward({ id: 'a-B', documentNumber: 'DOC-B' })] });
    });

    expect(await screen.findByText('DOC-B')).toBeInTheDocument();
    expect(screen.queryByText('DOC-A')).not.toBeInTheDocument();
  });

  it('shows no guardian notice without router state', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [] });
    renderProfile();

    expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
    expect(screen.queryByText(/согласие родителя/)).not.toBeInTheDocument();
  });
});
