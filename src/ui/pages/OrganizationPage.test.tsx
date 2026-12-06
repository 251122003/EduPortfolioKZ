import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http';
import * as organizationApi from '../../api/organization';
import { routes } from '../../router';
import { useOrganizationStore } from '../../stores/organizationStore';
import { useSessionStore } from '../../stores/sessionStore';
import { makeOrgAward, makeOrgUser } from '../../test/organization';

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
  getOrganizationAwards: vi.fn(),
}));

function renderOrg(): void {
  const router = createMemoryRouter(routes, { initialEntries: ['/org'] });
  render(<RouterProvider router={router} />);
}

const notVerifiedText = /Организация ещё не подтверждена администратором/;

describe('OrganizationPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
    useSessionStore.setState({ user: makeOrgUser(), checked: true, loading: false, error: null });
  });

  it('shows the title, the organization name and loading', () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockReturnValue(new Promise(() => undefined));
    renderOrg();

    expect(screen.getByRole('heading', { level: 1, name: 'Кабинет организации' })).toBeInTheDocument();
    expect(screen.getByText('Школа № 1')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
  });

  it('shows the issued awards with status text and the document number', async () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({
      awards: [
        makeOrgAward({ id: 'a1', status: 'active' }),
        makeOrgAward({ id: 'a2', status: 'revoked', type: 'certificate', place: null, documentNumber: 'CERT-7' }),
      ],
    });
    renderOrg();

    const list = await screen.findByRole('list', { name: 'Список выданных наград' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    const diploma = screen.getByRole('article', { name: 'Диплом · 1 место' });
    expect(diploma).toHaveTextContent('Действителен');
    expect(diploma).toHaveTextContent('Иванов Иван');
    expect(diploma).toHaveTextContent('15.03.2025');
    expect(diploma).toHaveTextContent('20.03.2025');
    const certificate = screen.getByRole('article', { name: 'Сертификат' });
    expect(certificate).toHaveTextContent('Отозван');
    expect(within(certificate).getByText('CERT-7')).toHaveClass('font-mono');
  });

  it('shows a message when there are no awards', async () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards: [] });
    renderOrg();

    expect(await screen.findByText('Организация пока не выдала ни одной награды')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows an error with a retry button that loads again', async () => {
    vi.mocked(organizationApi.getOrganizationAwards)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce({ awards: [makeOrgAward()] });
    renderOrg();

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('list', { name: 'Список выданных наград' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(2);
  });

  it('"Повторить" sends one request even when clicked twice', async () => {
    vi.mocked(organizationApi.getOrganizationAwards)
      .mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'Internal server error'))
      .mockReturnValueOnce(new Promise(() => undefined));
    renderOrg();

    const retry = await screen.findByRole('button', { name: 'Повторить' });
    fireEvent.click(retry);
    fireEvent.click(retry);

    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(2);
  });

  it.each(['pending', 'rejected', 'suspended'] as const)(
    'an organization with status %s sees the not-verified message and no request is sent',
    (status) => {
      useSessionStore.setState({ user: makeOrgUser(status) });
      renderOrg();

      expect(screen.getByRole('status')).toHaveTextContent(notVerifiedText);
      expect(organizationApi.getOrganizationAwards).not.toHaveBeenCalled();
    },
  );

  it('403 ORGANIZATION_NOT_VERIFIED from the API shows the message without retry', async () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockRejectedValue(
      new ApiError(403, 'ORGANIZATION_NOT_VERIFIED', 'Organization is not verified'),
    );
    renderOrg();

    expect(await screen.findByText(notVerifiedText)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('403 FORBIDDEN from the API says the page is for organizations', async () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    renderOrg();

    expect(await screen.findByText('Эта страница доступна только организациям')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
  });

  it('the header has no "Мой профиль" link for an organization', () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockReturnValue(new Promise(() => undefined));
    renderOrg();

    expect(screen.queryByRole('link', { name: 'Мой профиль' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
  });
});
