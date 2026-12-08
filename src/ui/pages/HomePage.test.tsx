import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as announcementsApi from '../../api/announcements';
import { ApiError } from '../../api/http';
import * as organizationsApi from '../../api/organizations';
import { routes } from '../../router';
import { useSessionStore } from '../../stores/sessionStore';
import { makeAnnouncement } from '../../test/announcements';

// No network in tests: the API client is replaced with stubs.
vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

// The fact block is tested in FactOfWeek.test.tsx; here there is no active fact (204).
vi.mock('../../api/facts', () => ({
  getCurrentFact: () => Promise.resolve(undefined),
}));

vi.mock('../../api/announcements', () => ({
  getAnnouncements: vi.fn(),
}));

vi.mock('../../api/organizations', () => ({
  getPublicOrganizations: vi.fn(),
  getPublicOrganization: vi.fn(),
}));

function renderAt(path: string): void {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.mocked(announcementsApi.getAnnouncements).mockReset();
    vi.mocked(announcementsApi.getAnnouncements).mockResolvedValue({ announcements: [] });
    vi.mocked(organizationsApi.getPublicOrganizations).mockReset();
    vi.mocked(organizationsApi.getPublicOrganizations).mockResolvedValue({ organizations: [] });
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('renders the main heading and all sections', async () => {
    renderAt('/');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Все дипломы и сертификаты студента в одном месте',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Предстоящие соревнования' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Для кого' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Как это работает' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Подтверждённые организации' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Частые вопросы' })).toBeInTheDocument();
    expect(await screen.findByText('Пока нет анонсов предстоящих соревнований')).toBeInTheDocument();
    expect(await screen.findByText('Пока нет подтверждённых организаций')).toBeInTheDocument();
    expect(announcementsApi.getAnnouncements).toHaveBeenCalledOnce();
    expect(organizationsApi.getPublicOrganizations).toHaveBeenCalledOnce();
  });

  it('links a verified organization to its public page', async () => {
    vi.mocked(organizationsApi.getPublicOrganizations).mockResolvedValue({
      organizations: [{ id: 'o1', name: 'Школа № 1', type: 'school' }],
    });
    renderAt('/');

    const list = await screen.findByRole('list', { name: 'Список подтверждённых организаций' });
    expect(within(list).getByRole('link', { name: /Школа № 1/ })).toHaveAttribute('href', '/organizations/o1');
  });

  it('a failed organizations load leaves the rest of the page working', async () => {
    vi.mocked(organizationsApi.getPublicOrganizations).mockRejectedValue(new ApiError(500, 'INTERNAL', 'x'));
    renderAt('/');

    expect(await screen.findByText('Не удалось загрузить список организаций')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Частые вопросы' })).toBeInTheDocument();
  });

  it('shows an announcement on the home page without signing in', async () => {
    vi.mocked(announcementsApi.getAnnouncements).mockResolvedValue({
      announcements: [makeAnnouncement({ title: 'Городская олимпиада' })],
    });
    renderAt('/');

    const list = await screen.findByRole('list', { name: 'Список предстоящих соревнований' });
    expect(within(list).getByRole('heading', { level: 3, name: 'Городская олимпиада' })).toBeInTheDocument();
  });

  it('a failed announcements load leaves the rest of the page working', async () => {
    vi.mocked(announcementsApi.getAnnouncements).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Network error'));
    renderAt('/');

    expect(await screen.findByText('Не удалось загрузить анонсы соревнований')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Зарегистрироваться' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('heading', { level: 2, name: 'Как это работает' })).toBeInTheDocument();
  });

  it('has links to register, verify and login', () => {
    renderAt('/');

    expect(screen.getByRole('link', { name: 'Зарегистрироваться' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Проверить диплом' })).toHaveAttribute('href', '#how-it-works');
    expect(screen.getByRole('link', { name: 'Зарегистрировать организацию' })).toHaveAttribute(
      'href',
      '/register/organization',
    );
    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'EduPortfolio KZ' })).toHaveAttribute('href', '/');
  });

  it('shows Logout instead of Login when signed in', () => {
    useSessionStore.setState({
      user: { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName: null },
    });
    renderAt('/');

    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Войти' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мой профиль' })).toHaveAttribute('href', '/me');
  });

  it('shows the 404 page for an unknown path', () => {
    renderAt('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeInTheDocument();
  });
});
