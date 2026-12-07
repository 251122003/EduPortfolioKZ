import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http';
import * as organizationApi from '../../api/organization';
import { routes } from '../../router';
import { useEventsStore } from '../../stores/eventsStore';
import { useOrganizationStore } from '../../stores/organizationStore';
import { useSessionStore } from '../../stores/sessionStore';
import { makeOrgAward, makeOrgEvent, makeOrgUser } from '../../test/organization';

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
  getEvents: vi.fn(),
  createEvent: vi.fn(),
  createAward: vi.fn(),
}));

function renderOrg(): void {
  const router = createMemoryRouter(routes, { initialEntries: ['/org'] });
  render(<RouterProvider router={router} />);
}

const notVerifiedText = /Организация ещё не подтверждена администратором/;

function awardsSection(): HTMLElement {
  return screen.getByRole('region', { name: 'Выданные награды' });
}

describe('OrganizationPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
    useEventsStore.setState({ events: null, loading: false, error: null });
    useSessionStore.setState({ user: makeOrgUser(), checked: true, loading: false, error: null });
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
  });

  it('shows the title, the organization name and loading', () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockReturnValue(new Promise(() => undefined));
    renderOrg();

    expect(screen.getByRole('heading', { level: 1, name: 'Кабинет организации' })).toBeInTheDocument();
    expect(screen.getByText('Школа № 1')).toBeInTheDocument();
    expect(within(awardsSection()).getByRole('status')).toHaveTextContent('Загрузка…');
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

    expect(within(awardsSection()).getByRole('status')).toHaveTextContent('Загрузка…');
    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['pending', 'Заявка ещё на рассмотрении у администратора'],
    ['rejected', 'Заявка отклонена администратором'],
    ['suspended', 'Работа организации приостановлена администратором'],
  ] as const)(
    'an organization with status %s sees its own status text and no request is sent',
    (status, text) => {
      useSessionStore.setState({ user: makeOrgUser(status) });
      renderOrg();

      const message = screen.getByRole('status');
      expect(message).toHaveTextContent(text);
      expect(message).not.toHaveTextContent(notVerifiedText);
      expect(organizationApi.getOrganizationAwards).not.toHaveBeenCalled();
      expect(organizationApi.getEvents).not.toHaveBeenCalled();
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Создать событие' })).not.toBeInTheDocument();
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

function eventsSection(): HTMLElement {
  return screen.getByRole('region', { name: 'События' });
}

function change(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('OrganizationPage: events', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
    useEventsStore.setState({ events: null, loading: false, error: null });
    useSessionStore.setState({ user: makeOrgUser(), checked: true, loading: false, error: null });
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards: [] });
  });

  it('shows loading, then the events with date, level and subject', async () => {
    let resolve: (value: { events: ReturnType<typeof makeOrgEvent>[] }) => void = () => undefined;
    vi.mocked(organizationApi.getEvents).mockReturnValue(new Promise((done) => (resolve = done)));
    renderOrg();

    expect(within(eventsSection()).getByRole('status')).toHaveTextContent('Загрузка…');
    resolve({ events: [makeOrgEvent(), makeOrgEvent({ id: 'e2', title: 'Турнир', subject: 'robotics' })] });

    const list = await screen.findByRole('list', { name: 'Список событий' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(list).toHaveTextContent('Городская олимпиада');
    expect(list).toHaveTextContent('15.03.2025 · Районный · Математика');
    expect(list).toHaveTextContent('robotics');
  });

  it('with no events shows the empty text and a hint instead of the award form', async () => {
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
    renderOrg();

    expect(await screen.findByText('Событий пока нет. Создайте первое событие')).toBeInTheDocument();
    expect(screen.getByText(/Сначала создайте событие/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Выдать награду' })).not.toBeInTheDocument();
  });

  it('shows a load error with a retry that loads again', async () => {
    vi.mocked(organizationApi.getEvents)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce({ events: [makeOrgEvent()] });
    renderOrg();

    expect(await within(eventsSection()).findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(within(eventsSection()).getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('list', { name: 'Список событий' })).toBeInTheDocument();
    expect(organizationApi.getEvents).toHaveBeenCalledTimes(2);
  });

  it('creates an event: it appears in the list and in the award form, the form is cleared', async () => {
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
    const created = makeOrgEvent({ id: 'e9', title: 'Олимпиада по физике', date: '2025-04-01', level: 'school', subject: 'physics' });
    vi.mocked(organizationApi.createEvent).mockResolvedValue(created);
    renderOrg();
    await screen.findByText('Событий пока нет. Создайте первое событие');

    change('Название', '  Олимпиада по физике ');
    change('Дата проведения', '2025-04-01');
    change('Уровень', 'school');
    change('Предмет', 'physics');
    fireEvent.click(screen.getByRole('button', { name: 'Создать событие' }));

    expect(await screen.findByText('Событие создано')).toBeInTheDocument();
    expect(organizationApi.createEvent).toHaveBeenCalledWith({
      title: 'Олимпиада по физике',
      date: '2025-04-01',
      level: 'school',
      subject: 'physics',
    });
    expect(screen.getByRole('list', { name: 'Список событий' })).toHaveTextContent('Олимпиада по физике');
    expect(screen.getByLabelText('Название')).toHaveValue('');
    const form = screen.getByRole('form', { name: 'Выдать награду' });
    expect(within(form).getByRole('option', { name: 'Олимпиада по физике (01.04.2025)' })).toBeInTheDocument();
  });

  it('does not send an event with empty fields', async () => {
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
    renderOrg();
    fireEvent.click(screen.getByRole('button', { name: 'Создать событие' }));

    expect(screen.getByLabelText('Название')).toHaveAccessibleDescription('Заполните это поле');
    expect(screen.getByLabelText('Дата проведения')).toHaveAccessibleDescription('Заполните это поле');
    expect(organizationApi.createEvent).not.toHaveBeenCalled();
    await screen.findByText('Событий пока нет. Создайте первое событие');
  });

  it('422 for the event shows the error under the field', async () => {
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
    vi.mocked(organizationApi.createEvent).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'date: Invalid ISO date'),
    );
    renderOrg();
    await screen.findByText('Событий пока нет. Создайте первое событие');

    change('Название', 'Олимпиада');
    change('Дата проведения', '2025-04-01');
    change('Предмет', 'Физика');
    fireEvent.click(screen.getByRole('button', { name: 'Создать событие' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Дата проведения')).toHaveAccessibleDescription('Проверьте значение поля'),
    );
    expect(screen.queryByText('Invalid ISO date')).not.toBeInTheDocument();
  });
});

describe('OrganizationPage: issue an award', () => {
  const event = makeOrgEvent();

  beforeEach(() => {
    vi.resetAllMocks();
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
    useEventsStore.setState({ events: null, loading: false, error: null });
    useSessionStore.setState({ user: makeOrgUser(), checked: true, loading: false, error: null });
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [event] });
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards: [] });
  });

  async function fillAward(): Promise<void> {
    await screen.findByRole('form', { name: 'Выдать награду' });
    change('ИИН участника', '080101 500125');
    change('ФИО участника', ' Петров Пётр ');
    change('Телефон участника', '+7 701 234 56 78');
    change('Тип награды', 'diploma');
    change('Место', '2');
    change('Номер документа', 'DOC-77');
  }

  function submit(): void {
    fireEvent.click(screen.getByRole('button', { name: 'Выдать награду' }));
  }

  it('issues an award: success text, cleared form and the refreshed list', async () => {
    const award = makeOrgAward({ id: 'new', participantName: 'Петров Пётр', documentNumber: 'DOC-77', place: 2 });
    vi.mocked(organizationApi.createAward).mockResolvedValue(award);
    vi.mocked(organizationApi.getOrganizationAwards)
      .mockResolvedValueOnce({ awards: [] })
      .mockResolvedValueOnce({ awards: [award] });
    renderOrg();
    expect(await screen.findByText('Организация пока не выдала ни одной награды')).toBeInTheDocument();
    await fillAward();
    submit();

    expect(await screen.findByText('Награда выдана')).toBeInTheDocument();
    expect(organizationApi.createAward).toHaveBeenCalledWith(event.id, {
      iin: '080101500125',
      fullName: 'Петров Пётр',
      phone: '+7 701 234 56 78',
      type: 'diploma',
      place: 2,
      documentNumber: 'DOC-77',
    });
    expect(screen.getByLabelText('ИИН участника')).toHaveValue('');
    expect(screen.getByLabelText('ФИО участника')).toHaveValue('');
    expect(screen.getByLabelText('Номер документа')).toHaveValue('');
    expect(screen.getByLabelText('Событие')).toHaveValue(event.id);

    const list = await screen.findByRole('list', { name: 'Список выданных наград' });
    expect(list).toHaveTextContent('Петров Пётр');
    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(2);
  });

  it('sends place null when it is empty', async () => {
    vi.mocked(organizationApi.createAward).mockResolvedValue(makeOrgAward());
    renderOrg();
    await fillAward();
    change('Место', '');
    submit();

    await screen.findByText('Награда выдана');
    expect(vi.mocked(organizationApi.createAward).mock.calls[0][1]).toMatchObject({ place: null });
  });

  it('checks the fields before sending', async () => {
    renderOrg();
    await fillAward();
    change('ИИН участника', '080101500126');
    change('Телефон участника', '123');
    change('Место', '0');
    change('ФИО участника', ' ');
    submit();

    expect(screen.getByLabelText('ИИН участника')).toHaveAccessibleDescription(/такого номера не существует/);
    expect(screen.getByLabelText('ИИН участника')).toHaveFocus();
    expect(screen.getByLabelText('ФИО участника')).toHaveAccessibleDescription(/Заполните это поле/);
    expect(screen.getByLabelText('Телефон участника')).toHaveAccessibleDescription(/Проверьте номер телефона/);
    expect(screen.getByLabelText('Место')).toHaveAccessibleDescription(/целым числом больше нуля/);
    expect(organizationApi.createAward).not.toHaveBeenCalled();
  });

  it('422 shows the errors under the fields named by the server', async () => {
    vi.mocked(organizationApi.createAward).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'iin: Invalid IIN; phone: Invalid phone number'),
    );
    renderOrg();
    await fillAward();
    submit();

    await waitFor(() =>
      expect(screen.getByLabelText('ИИН участника')).toHaveAccessibleDescription(/Проверьте значение поля/),
    );
    expect(screen.getByLabelText('Телефон участника')).toHaveAccessibleDescription(/Проверьте значение поля/);
    expect(screen.getByLabelText('ФИО участника')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(/Invalid/)).not.toBeInTheDocument();
    // The entered data stays, so the organization can fix it.
    expect(screen.getByLabelText('Номер документа')).toHaveValue('DOC-77');
  });

  it('422 without known fields shows the general text', async () => {
    vi.mocked(organizationApi.createAward).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'Invalid input'),
    );
    renderOrg();
    await fillAward();
    submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте правильность заполнения полей');
  });

  it('AWARD_EXISTS is shown under the document number', async () => {
    vi.mocked(organizationApi.createAward).mockRejectedValue(new ApiError(409, 'AWARD_EXISTS', 'exists'));
    renderOrg();
    await fillAward();
    submit();

    await waitFor(() =>
      expect(screen.getByLabelText('Номер документа')).toHaveAccessibleDescription(
        'Награда с таким номером документа уже есть у вашей организации',
      ),
    );
    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['PARTICIPANT_DATA_MISMATCH', 409, /ФИО или телефон не совпадают/],
    ['NOT_FOUND', 404, /Событие не найдено/],
    ['ORGANIZATION_NOT_VERIFIED', 403, notVerifiedText],
    ['INTERNAL_ERROR', 500, /Ошибка на сервере/],
  ] as const)('%s shows a clear text above the button', async (code, status, text) => {
    vi.mocked(organizationApi.createAward).mockRejectedValue(new ApiError(status, code, 'server text'));
    renderOrg();
    await fillAward();
    submit();

    const form = screen.getByRole('form', { name: 'Выдать награду' });
    expect(await within(form).findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(screen.queryByText('Награда выдана')).not.toBeInTheDocument();
  });

  it('a double click sends one request and the button is disabled while it runs', async () => {
    vi.mocked(organizationApi.createAward).mockReturnValue(new Promise(() => undefined));
    renderOrg();
    await fillAward();
    const button = screen.getByRole('button', { name: 'Выдать награду' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(organizationApi.createAward).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
  });

  it('a double click on "Создать событие" sends one request', async () => {
    vi.mocked(organizationApi.createEvent).mockReturnValue(new Promise(() => undefined));
    renderOrg();
    await screen.findByRole('list', { name: 'Список событий' });
    change('Название', 'Олимпиада');
    change('Дата проведения', '2025-04-01');
    change('Предмет', 'Физика');
    const button = screen.getByRole('button', { name: 'Создать событие' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(organizationApi.createEvent).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
  });
});
