import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http';
import * as organizationsApi from '../../api/organizations';
import { useLanguageStore } from '../../stores/languageStore';
import type { PublicOrganizationListItem, PublicOrganizationsResponse } from '../../types/api';
import { VerifiedOrganizationsContainer } from './VerifiedOrganizationsContainer';

// No network in tests: the API client is replaced with a stub.
vi.mock('../../api/organizations', () => ({
  getPublicOrganizations: vi.fn(),
  getPublicOrganization: vi.fn(),
}));

const organizations: PublicOrganizationListItem[] = [
  { id: 'o1', name: 'Центр «Дарын»', type: 'organizer' },
  { id: 'o2', name: 'Школа № 1', type: 'school' },
];

function renderList(): void {
  render(
    <MemoryRouter>
      <VerifiedOrganizationsContainer />
    </MemoryRouter>,
  );
}

async function cards(name = 'Список подтверждённых организаций'): Promise<HTMLElement[]> {
  const list = await screen.findByRole('list', { name });
  return within(list).getAllByRole('listitem');
}

describe('VerifiedOrganizationsContainer', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
  });

  afterEach(() => {
    useLanguageStore.setState({ language: 'ru' });
  });

  it('shows the title and loading until the answer comes', async () => {
    let resolve: (value: PublicOrganizationsResponse) => void = () => undefined;
    vi.mocked(organizationsApi.getPublicOrganizations).mockReturnValue(new Promise((done) => (resolve = done)));
    renderList();

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Подтверждённые организации',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');

    resolve({ organizations });
    expect(await cards()).toHaveLength(2);
    expect(screen.queryByText('Загрузка…')).not.toBeInTheDocument();
  });

  it('shows each organization as a link to its public page, in the server order', async () => {
    vi.mocked(organizationsApi.getPublicOrganizations).mockResolvedValue({
      organizations,
    });
    renderList();

    const [first, second] = await cards();
    const firstLink = within(first).getByRole('link', {
      name: /Центр «Дарын»/,
    });
    expect(firstLink).toHaveAttribute('href', '/organizations/o1');
    expect(firstLink).toHaveTextContent('Организатор мероприятий');
    expect(first).toHaveTextContent('ЦД');
    expect(within(second).getByRole('link', { name: /Школа № 1/ })).toHaveAttribute('href', '/organizations/o2');
    expect(second).toHaveTextContent('Школа');
  });

  it('shows the empty text when there are no organizations', async () => {
    vi.mocked(organizationsApi.getPublicOrganizations).mockResolvedValue({
      organizations: [],
    });
    renderList();

    expect(await screen.findByText('Пока нет подтверждённых организаций')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows a quiet error with a retry that loads again', async () => {
    vi.mocked(organizationsApi.getPublicOrganizations)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce({ organizations });
    renderList();

    expect(await screen.findByText('Не удалось загрузить список организаций')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await cards()).toHaveLength(2);
    expect(organizationsApi.getPublicOrganizations).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Не удалось загрузить список организаций')).not.toBeInTheDocument();
  });

  it('does not start a second request while a retry is running', async () => {
    let resolve: (value: PublicOrganizationsResponse) => void = () => undefined;
    vi.mocked(organizationsApi.getPublicOrganizations)
      .mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'x'))
      .mockReturnValueOnce(new Promise((done) => (resolve = done)));
    renderList();

    const button = await screen.findByRole('button', { name: 'Повторить' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    expect(organizationsApi.getPublicOrganizations).toHaveBeenCalledTimes(2);
    resolve({ organizations });
    expect(await cards()).toHaveLength(2);
    expect(organizationsApi.getPublicOrganizations).toHaveBeenCalledTimes(2);
  });

  it('works in Kazakh and keeps the names as entered', async () => {
    useLanguageStore.setState({ language: 'kk' });
    vi.mocked(organizationsApi.getPublicOrganizations).mockResolvedValue({
      organizations,
    });
    renderList();

    expect(screen.getByRole('heading', { level: 2, name: 'Расталған ұйымдар' })).toBeInTheDocument();
    const [first] = await cards('Расталған ұйымдар тізімі');
    expect(first).toHaveTextContent('Центр «Дарын»');
    expect(first).toHaveTextContent('Іс-шара ұйымдастырушысы');
  });

  it('shows the Kazakh empty and error texts', async () => {
    useLanguageStore.setState({ language: 'kk' });
    vi.mocked(organizationsApi.getPublicOrganizations)
      .mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'x'))
      .mockResolvedValueOnce({ organizations: [] });
    renderList();

    expect(await screen.findByText('Ұйымдар тізімін жүктеу мүмкін болмады')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Қайталау' }));
    expect(await screen.findByText('Расталған ұйымдар әзірге жоқ')).toBeInTheDocument();
  });
});
