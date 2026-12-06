import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminApi from '../../api/admin';
import { ApiError } from '../../api/http';
import { routes } from '../../router';
import { useAdminOrganizationsStore } from '../../stores/adminOrganizationsStore';
import { useSessionStore } from '../../stores/sessionStore';
import { adminUser, makeAdminOrg } from '../../test/admin';
import { makeOrgUser } from '../../test/organization';
import type { AdminOrganization, MeResponse } from '../../types/api';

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
  getEvents: () => Promise.resolve({ events: [] }),
  createEvent: vi.fn(),
  createAward: vi.fn(),
}));

vi.mock('../../api/admin', () => ({
  getAdminOrganizations: vi.fn(),
  verifyOrganization: vi.fn(),
}));

const student: MeResponse = { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null };

const pending = makeAdminOrg({ id: 'o1', name: 'Demo Pending School', createdAt: '2026-12-04T10:00:00.000Z' });
const verified = makeAdminOrg({
  id: 'o2',
  name: 'Demo Organization',
  status: 'verified',
  createdAt: '2026-11-24T08:00:00.000Z',
});
const rejected = makeAdminOrg({ id: 'o3', name: 'Школа-лицей №15', status: 'rejected' });
const all: AdminOrganization[] = [pending, verified, rejected];

function renderAt(path = '/admin'): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

function card(name: string): HTMLElement {
  return screen.getByRole('article', { name });
}

function summaryValue(label: string): string | null {
  const summary = screen.getByRole('region', { name: 'Сводка по организациям' });
  return within(summary).getByText(label).nextElementSibling?.textContent ?? null;
}

describe('AdminPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAdminOrganizationsStore.setState({
      organizations: null,
      loading: false,
      error: null,
      verifyingId: null,
      notice: null,
    });
    useSessionStore.setState({ user: adminUser, checked: true, loading: false, error: null });
  });

  it('shows the title and loading', () => {
    vi.mocked(adminApi.getAdminOrganizations).mockReturnValue(new Promise(() => undefined));
    renderAt();

    expect(screen.getByRole('heading', { level: 1, name: 'Организации' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
  });

  it('shows the summary and the list with date and status; only pending has a button', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    renderAt();

    const list = await screen.findByRole('list', { name: 'Список организаций' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(summaryValue('Ожидают проверки')).toBe('1');
    expect(summaryValue('Подтверждены')).toBe('1');

    expect(card('Demo Pending School')).toHaveTextContent('Добавлена 04.12.2026');
    expect(card('Demo Pending School')).toHaveTextContent('Статус: Ожидает проверки');
    expect(within(card('Demo Pending School')).getByRole('button', { name: 'Подтвердить' })).toBeEnabled();
    expect(card('Demo Organization')).toHaveTextContent('Подтверждена');
    expect(card('Школа-лицей №15')).toHaveTextContent('Отклонена');
    expect(within(card('Demo Organization')).queryByRole('button')).not.toBeInTheDocument();
    expect(within(card('Школа-лицей №15')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows a message when there are no organizations', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: [] });
    renderAt();

    expect(await screen.findByText('Организаций пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows an error with a retry button that loads again', async () => {
    vi.mocked(adminApi.getAdminOrganizations)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce({ organizations: all });
    renderAt();

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('list', { name: 'Список организаций' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).toHaveBeenCalledTimes(2);
  });

  it('verifies a pending organization: message, status and summary are updated', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    vi.mocked(adminApi.verifyOrganization).mockResolvedValue({ ...pending, status: 'verified' });
    renderAt();
    await screen.findByRole('list', { name: 'Список организаций' });

    fireEvent.click(within(card('Demo Pending School')).getByRole('button', { name: 'Подтвердить' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Организация «Demo Pending School» подтверждена');
    expect(adminApi.verifyOrganization).toHaveBeenCalledWith('o1');
    expect(card('Demo Pending School')).toHaveTextContent('Подтверждена');
    expect(within(card('Demo Pending School')).queryByRole('button')).not.toBeInTheDocument();
    expect(summaryValue('Ожидают проверки')).toBe('0');
    expect(summaryValue('Подтверждены')).toBe('2');
  });

  it('409 shows a clear text and reloads the list', async () => {
    vi.mocked(adminApi.getAdminOrganizations)
      .mockResolvedValueOnce({ organizations: all })
      .mockResolvedValueOnce({ organizations: [{ ...pending, status: 'verified' }, verified, rejected] });
    vi.mocked(adminApi.verifyOrganization).mockRejectedValue(
      new ApiError(409, 'ORGANIZATION_STATUS_CONFLICT', 'Only a pending organization can be verified'),
    );
    renderAt();
    await screen.findByRole('list', { name: 'Список организаций' });

    fireEvent.click(within(card('Demo Pending School')).getByRole('button', { name: 'Подтвердить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Организация уже подтверждена или её статус изменился. Список обновлён',
    );
    expect(await screen.findByRole('list', { name: 'Список организаций' })).toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).toHaveBeenCalledTimes(2);
    expect(within(card('Demo Pending School')).queryByRole('button')).not.toBeInTheDocument();
    expect(summaryValue('Ожидают проверки')).toBe('0');
    expect(screen.queryByText('Only a pending organization can be verified')).not.toBeInTheDocument();
  });

  it('a double click sends one request and the button is disabled while it runs', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    vi.mocked(adminApi.verifyOrganization).mockReturnValue(new Promise(() => undefined));
    renderAt();
    await screen.findByRole('list', { name: 'Список организаций' });

    const button = within(card('Demo Pending School')).getByRole('button', { name: 'Подтвердить' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(adminApi.verifyOrganization).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Подтверждаем…');
  });

  it('the header has the admin link and no "Мой профиль" for an admin', () => {
    vi.mocked(adminApi.getAdminOrganizations).mockReturnValue(new Promise(() => undefined));
    renderAt();

    expect(screen.getByRole('link', { name: 'Панель администратора' })).toHaveAttribute('href', '/admin');
    expect(screen.queryByRole('link', { name: 'Мой профиль' })).not.toBeInTheDocument();
  });
});

describe('/admin role guard', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('sends a student to /me without the admin link', () => {
    useSessionStore.setState({ user: student });
    const router = renderAt();

    expect(router.state.location.pathname).toBe('/me');
    expect(screen.queryByRole('link', { name: 'Панель администратора' })).not.toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });

  it('sends an organization to /org without the admin link', () => {
    useSessionStore.setState({ user: makeOrgUser() });
    const router = renderAt();

    expect(router.state.location.pathname).toBe('/org');
    expect(screen.queryByRole('link', { name: 'Панель администратора' })).not.toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });

  it('sends a guest to /login and keeps /admin as the page to return to', () => {
    const router = renderAt();

    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({ from: '/admin' });
    expect(screen.queryByRole('link', { name: 'Панель администратора' })).not.toBeInTheDocument();
  });
});
