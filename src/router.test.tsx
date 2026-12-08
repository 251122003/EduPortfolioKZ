import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from './api/auth';
import { ApiError } from './api/http';
import { routes } from './router';
import { useSessionStore } from './stores/sessionStore';
import type { MeResponse } from './types/api';

const student: MeResponse = { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName: null };

vi.mock('./api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

vi.mock('./api/awards', () => ({
  getMyAwards: () => Promise.resolve({ awards: [] }),
}));

// The home page loads the announcements (BE-32); their block has its own tests.
vi.mock('./api/announcements', () => ({
  getAnnouncements: () => Promise.resolve({ announcements: [] }),
}));

vi.mock('./api/shareLinks', () => ({
  createShareLink: () => new Promise(() => undefined),
  listShareLinks: () => new Promise(() => undefined),
  revokeShareLink: () => new Promise(() => undefined),
  getVerification: () => new Promise(() => undefined),
}));

function renderAt(path: string): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('routes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it.each([
    ['/register', 'Регистрация'],
    ['/register/otp', 'Подтверждение по SMS'],
    ['/login', 'Вход'],
    ['/v/some-token', 'Проверка диплома'],
  ])('%s shows the page title', (path, title) => {
    renderAt(path);

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  it('/org shows the organization page to a signed-in user', () => {
    useSessionStore.setState({
      user: { userId: 'u2', role: 'organization', locale: 'ru', studentId: null, organization: null, fullName: null },
    });
    renderAt('/org');

    expect(screen.getByRole('heading', { level: 1, name: 'Кабинет организации' })).toBeInTheDocument();
  });

  it('Logout clears the session and goes home', async () => {
    vi.mocked(authApi.logout).mockResolvedValue(undefined);
    useSessionStore.setState({
      user: { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName: null },
    });
    const router = renderAt('/me');

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(authApi.logout).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'Войти' })).toBeInTheDocument();
  });

  it('Logout that fails stays on the page and shows the error', async () => {
    vi.mocked(authApi.logout).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Network error'));
    useSessionStore.setState({ user: student });
    const router = renderAt('/me');

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    expect(router.state.location.pathname).toBe('/me');
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeEnabled();
  });

  it('Logout cannot be sent twice while the request runs', async () => {
    let resolve: () => void = () => undefined;
    vi.mocked(authApi.logout).mockReturnValue(
      new Promise<void>((done) => {
        resolve = done;
      }),
    );
    useSessionStore.setState({ user: student });
    const router = renderAt('/me');
    const button = screen.getByRole('button', { name: 'Выйти' });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(authApi.logout).toHaveBeenCalledTimes(1);

    resolve();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(authApi.logout).toHaveBeenCalledTimes(1);
  });
});
