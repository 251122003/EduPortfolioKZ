import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  updateOrganizationStatus: vi.fn(),
}));

// The AI flag block is tested in AdminAiFlagsContainer.test.tsx; here it only needs an empty list.
vi.mock('../../api/adminAiFlags', () => ({
  getAdminAiFlags: () => Promise.resolve({ flags: [] }),
  updateAiFlagStatus: vi.fn(),
}));

// The change request block is tested in AdminChangeRequestsContainer.test.tsx; here it only needs an empty list.
vi.mock('../../api/changeRequests', () => ({
  createChangeRequest: vi.fn(),
  getChangeRequests: () => Promise.resolve({ changeRequests: [] }),
  getAdminChangeRequests: () => Promise.resolve({ changeRequests: [] }),
  reviewChangeRequest: vi.fn(),
}));

// The fact block is tested in AdminFactsContainer.test.tsx; here it only needs an empty list.
vi.mock('../../api/facts', () => ({
  getCurrentFact: () => Promise.resolve(undefined),
  getAdminFacts: () => Promise.resolve({ facts: [] }),
  createFact: vi.fn(),
  updateFact: vi.fn(),
  deleteFact: vi.fn(),
}));

const student: MeResponse = { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName: null };

const pending = makeAdminOrg({ id: 'o1', name: 'Demo Pending School', createdAt: '2026-12-04T10:00:00.000Z' });
const verified = makeAdminOrg({
  id: 'o2',
  name: 'Demo Organization',
  status: 'verified',
  createdAt: '2026-11-24T08:00:00.000Z',
});
const rejected = makeAdminOrg({ id: 'o3', name: 'Школа-лицей №15', status: 'rejected' });
const suspended = makeAdminOrg({ id: 'o4', name: 'Suspended Gymnasium', status: 'suspended' });
const all: AdminOrganization[] = [pending, verified, rejected, suspended];

const summaryLabels = {
  pending: 'Ожидают проверки',
  verified: 'Подтверждены',
  rejected: 'Отклонены',
  suspended: 'Приостановлены',
} as const;

function buttonNames(name: string): string[] {
  return within(card(name))
    .queryAllByRole('button')
    .map((button) => button.textContent ?? '');
}

async function openList(): Promise<HTMLElement> {
  return screen.findByRole('list', { name: 'Список организаций' });
}

function renderAt(path = '/admin'): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

function tab(name: string): HTMLElement {
  return screen.getByRole('tab', { name });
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
      running: null,
      notice: null,
    });
    useSessionStore.setState({ user: adminUser, checked: true, loading: false, error: null });
  });

  it('shows the title, four tabs and only the organizations tab by default', () => {
    vi.mocked(adminApi.getAdminOrganizations).mockReturnValue(new Promise(() => undefined));
    renderAt();

    expect(screen.getByRole('heading', { level: 1, name: 'Организации' })).toBeInTheDocument();
    const tablist = screen.getByRole('tablist', { name: 'Разделы админ-панели' });
    expect(within(tablist).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Организации',
      'Заявки на изменение',
      'AI-флаги',
      'Факты',
    ]);
    expect(tab('Организации')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Факты')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'admin-tab-organizations');
    // Only the chosen tab is mounted and loads its data.
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    expect(screen.queryByRole('heading', { level: 2, name: 'AI-флаги' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Заявки на изменение' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Факты' })).not.toBeInTheDocument();
  });

  it('a click switches the tab and writes it to the address', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    const router = renderAt();
    await openList();

    fireEvent.click(tab('Заявки на изменение'));

    expect(await screen.findByRole('heading', { level: 2, name: 'Заявки на изменение' })).toBeInTheDocument();
    expect(tab('Заявки на изменение')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Организации')).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('list', { name: 'Список организаций' })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?tab=change-requests');
  });

  it.each([
    ['facts', 'Факты'],
    ['ai-flags', 'AI-флаги'],
    ['change-requests', 'Заявки на изменение'],
  ])('?tab=%s opens that tab', async (value, name) => {
    renderAt(`/admin?tab=${value}`);

    expect(tab(name)).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('heading', { level: 2, name })).toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });

  it('an unknown ?tab opens organizations', () => {
    vi.mocked(adminApi.getAdminOrganizations).mockReturnValue(new Promise(() => undefined));
    renderAt('/admin?tab=bogus');

    expect(tab('Организации')).toHaveAttribute('aria-selected', 'true');
    expect(adminApi.getAdminOrganizations).toHaveBeenCalledTimes(1);
  });

  it('arrow keys, Home and End move between tabs and the focus follows', () => {
    vi.mocked(adminApi.getAdminOrganizations).mockReturnValue(new Promise(() => undefined));
    const router = renderAt();

    fireEvent.keyDown(tab('Организации'), { key: 'ArrowRight' });
    expect(tab('Заявки на изменение')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Заявки на изменение')).toHaveFocus();
    expect(tab('Заявки на изменение')).toHaveAttribute('tabindex', '0');
    expect(tab('Организации')).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(tab('Заявки на изменение'), { key: 'ArrowLeft' });
    fireEvent.keyDown(tab('Организации'), { key: 'ArrowLeft' });
    expect(tab('Факты')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Факты')).toHaveFocus();
    expect(router.state.location.search).toBe('?tab=facts');

    fireEvent.keyDown(tab('Факты'), { key: 'Home' });
    expect(tab('Организации')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('Организации'), { key: 'End' });
    expect(tab('Факты')).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the summary of all four statuses and the list with date and status', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    renderAt();

    const list = await openList();
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    for (const label of Object.values(summaryLabels)) expect(summaryValue(label)).toBe('1');

    expect(card('Demo Pending School')).toHaveTextContent('Добавлена 04.12.2026');
    expect(card('Demo Pending School')).toHaveTextContent('Статус: Ожидает проверки');
    expect(card('Demo Organization')).toHaveTextContent('Статус: Подтверждена');
    expect(card('Школа-лицей №15')).toHaveTextContent('Статус: Отклонена');
    expect(card('Suspended Gymnasium')).toHaveTextContent('Статус: Приостановлена');
  });

  it('every status has exactly its own buttons; rejected has none', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    renderAt();
    await openList();

    expect(buttonNames('Demo Pending School')).toEqual(['Подтвердить', 'Отклонить']);
    expect(buttonNames('Demo Organization')).toEqual(['Приостановить']);
    expect(buttonNames('Suspended Gymnasium')).toEqual(['Вернуть']);
    expect(buttonNames('Школа-лицей №15')).toEqual([]);
    for (const button of within(screen.getByRole('list', { name: 'Список организаций' })).getAllByRole('button')) {
      expect(button).toBeEnabled();
    }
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

  it.each([
    {
      button: 'Подтвердить',
      before: pending,
      status: 'verified',
      message: 'Организация «Demo Pending School» подтверждена',
      statusText: 'Подтверждена',
      buttonsAfter: ['Приостановить'],
      counts: { pending: '0', verified: '2', rejected: '1', suspended: '1' },
    },
    {
      button: 'Отклонить',
      before: pending,
      status: 'rejected',
      message: 'Заявка организации «Demo Pending School» отклонена',
      statusText: 'Отклонена',
      buttonsAfter: [],
      counts: { pending: '0', verified: '1', rejected: '2', suspended: '1' },
    },
    {
      button: 'Приостановить',
      before: verified,
      status: 'suspended',
      message: 'Работа организации «Demo Organization» приостановлена',
      statusText: 'Приостановлена',
      buttonsAfter: ['Вернуть'],
      counts: { pending: '1', verified: '0', rejected: '1', suspended: '2' },
    },
    {
      button: 'Вернуть',
      before: suspended,
      status: 'verified',
      message: 'Организация «Suspended Gymnasium» снова подтверждена и может выдавать награды',
      statusText: 'Подтверждена',
      buttonsAfter: ['Приостановить'],
      counts: { pending: '1', verified: '2', rejected: '1', suspended: '0' },
    },
  ] as const)(
    '«$button» sends PATCH with $status, updates the card and the summary and shows a message',
    async ({ button, before, status, message, statusText, buttonsAfter, counts }) => {
      vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
      vi.mocked(adminApi.updateOrganizationStatus).mockResolvedValue({ ...before, status });
      renderAt();
      await openList();

      fireEvent.click(within(card(before.name)).getByRole('button', { name: button }));

      expect(await screen.findByRole('status')).toHaveTextContent(message);
      expect(adminApi.updateOrganizationStatus).toHaveBeenCalledTimes(1);
      expect(adminApi.updateOrganizationStatus).toHaveBeenCalledWith(before.id, status);
      expect(card(before.name)).toHaveTextContent(`Статус: ${statusText}`);
      expect(buttonNames(before.name)).toEqual(buttonsAfter);
      for (const [key, value] of Object.entries(counts)) {
        expect(summaryValue(summaryLabels[key as keyof typeof summaryLabels])).toBe(value);
      }
      expect(adminApi.getAdminOrganizations).toHaveBeenCalledTimes(1);
    },
  );

  it('a double click sends one request; while it runs every button is disabled', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    vi.mocked(adminApi.updateOrganizationStatus).mockReturnValue(new Promise(() => undefined));
    renderAt();
    const list = await openList();

    const reject = within(card('Demo Pending School')).getByRole('button', { name: 'Отклонить' });
    fireEvent.click(reject);
    fireEvent.click(reject);
    fireEvent.click(within(card('Demo Organization')).getByRole('button', { name: 'Приостановить' }));

    expect(adminApi.updateOrganizationStatus).toHaveBeenCalledTimes(1);
    expect(adminApi.updateOrganizationStatus).toHaveBeenCalledWith('o1', 'rejected');
    expect(reject).toHaveTextContent('Выполняется…');
    expect(buttonNames('Demo Pending School')).toEqual(['Подтвердить', 'Выполняется…']);
    const buttons = within(list).getAllByRole('button');
    expect(buttons).toHaveLength(4);
    for (const button of buttons) expect(button).toBeDisabled();
  });

  it.each([
    [409, 'ORGANIZATION_STATUS_CONFLICT', 'Статус организации уже изменился. Список обновлён'],
    [404, 'NOT_FOUND', 'Организация не найдена. Список обновлён'],
  ] as const)('%i shows a clear text and reloads the list', async (httpStatus, code, text) => {
    const serverText = 'This organization status change is not allowed';
    vi.mocked(adminApi.getAdminOrganizations)
      .mockResolvedValueOnce({ organizations: all })
      .mockResolvedValueOnce({ organizations: [verified, rejected, { ...suspended, status: 'verified' }] });
    vi.mocked(adminApi.updateOrganizationStatus).mockRejectedValue(new ApiError(httpStatus, code, serverText));
    renderAt();
    await openList();

    fireEvent.click(within(card('Suspended Gymnasium')).getByRole('button', { name: 'Вернуть' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Demo Pending School' })).not.toBeInTheDocument());
    expect(adminApi.getAdminOrganizations).toHaveBeenCalledTimes(2);
    expect(buttonNames('Suspended Gymnasium')).toEqual(['Приостановить']);
    expect(summaryValue('Приостановлены')).toBe('0');
    expect(screen.queryByText(serverText)).not.toBeInTheDocument();
  });

  it('another error is shown by its code and the list stays', async () => {
    vi.mocked(adminApi.getAdminOrganizations).mockResolvedValue({ organizations: all });
    vi.mocked(adminApi.updateOrganizationStatus).mockRejectedValue(
      new ApiError(500, 'INTERNAL_ERROR', 'Internal server error'),
    );
    renderAt();
    await openList();

    fireEvent.click(within(card('Demo Organization')).getByRole('button', { name: 'Приостановить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка на сервере');
    expect(screen.queryByText('Internal server error')).not.toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole('list', { name: 'Список организаций' })).getAllByRole('listitem')).toHaveLength(4);
    expect(card('Demo Organization')).toHaveTextContent('Статус: Подтверждена');
    expect(within(card('Demo Organization')).getByRole('button', { name: 'Приостановить' })).toBeEnabled();
  });

  it('the header has the admin link and no "Мой профиль" for an admin', () => {
    vi.mocked(adminApi.getAdminOrganizations).mockReturnValue(new Promise(() => undefined));
    renderAt();

    expect(screen.getByRole('link', { name: 'Админ-панель' })).toHaveAttribute('href', '/admin');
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
    expect(screen.queryByRole('link', { name: 'Админ-панель' })).not.toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });

  it('sends an organization to /org without the admin link', () => {
    useSessionStore.setState({ user: makeOrgUser() });
    const router = renderAt();

    expect(router.state.location.pathname).toBe('/org');
    expect(screen.queryByRole('link', { name: 'Админ-панель' })).not.toBeInTheDocument();
    expect(adminApi.getAdminOrganizations).not.toHaveBeenCalled();
  });

  it('sends a guest to /login and keeps /admin as the page to return to', () => {
    const router = renderAt();

    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({ from: '/admin' });
    expect(screen.queryByRole('link', { name: 'Админ-панель' })).not.toBeInTheDocument();
  });
});
