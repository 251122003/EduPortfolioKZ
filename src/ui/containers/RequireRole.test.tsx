import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../router';
import { useSessionStore } from '../../stores/sessionStore';
import { makeOrgUser } from '../../test/organization';
import type { MeResponse } from '../../types/api';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

vi.mock('../../api/awards', () => ({
  getMyAwards: () => Promise.resolve({ awards: [] }),
}));

vi.mock('../../api/organization', () => ({
  getOrganizationAwards: () => Promise.resolve({ awards: [] }),
}));

vi.mock('../../api/admin', () => ({
  getAdminOrganizations: () => Promise.resolve({ organizations: [] }),
  updateOrganizationStatus: vi.fn(),
}));

vi.mock('../../api/changeRequests', () => ({
  getChangeRequests: () => Promise.resolve({ changeRequests: [] }),
  getAdminChangeRequests: () => Promise.resolve({ changeRequests: [] }),
}));

const student: MeResponse = { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName: null };
const admin: MeResponse = { userId: 'u3', role: 'admin', locale: 'ru', studentId: null, organization: null, fullName: null };

function renderAt(path: string): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('/org role guard', () => {
  beforeEach(() => {
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('sends a student to /me', async () => {
    useSessionStore.setState({ user: student });
    const router = renderAt('/org');

    expect(router.state.location.pathname).toBe('/me');
    expect(screen.getByRole('heading', { level: 1, name: 'Мои награды' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мой профиль' })).toBeInTheDocument();
    expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
  });

  it('sends an admin to /admin', async () => {
    useSessionStore.setState({ user: admin });
    const router = renderAt('/org');

    expect(router.state.location.pathname).toBe('/admin');
    expect(screen.queryByRole('link', { name: 'Мой профиль' })).not.toBeInTheDocument();
    expect(await screen.findByText('Организаций пока нет')).toBeInTheDocument();
  });

  it('sends a guest to /login', () => {
    const router = renderAt('/org');

    expect(router.state.location.pathname).toBe('/login');
  });

  it('opens /org for an organization', async () => {
    useSessionStore.setState({ user: makeOrgUser() });
    const router = renderAt('/org');

    expect(router.state.location.pathname).toBe('/org');
    expect(screen.getByRole('heading', { level: 1, name: 'Кабинет организации' })).toBeInTheDocument();
    expect(await screen.findByText('Организация пока не выдала ни одной награды')).toBeInTheDocument();
  });
});
