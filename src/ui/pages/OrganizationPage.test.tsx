import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http';
import * as organizationApi from '../../api/organization';
import { routes } from '../../router';
import { useChangeRequestsStore } from '../../stores/changeRequestsStore';
import { useEventsStore } from '../../stores/eventsStore';
import { useLanguageStore } from '../../stores/languageStore';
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
  updateAward: vi.fn(),
}));

// The change request form and "My requests" are tested in their own container tests;
// here "My requests" only needs an empty list.
vi.mock('../../api/changeRequests', () => ({
  createChangeRequest: vi.fn(),
  getChangeRequests: () => Promise.resolve({ changeRequests: [] }),
  getAdminChangeRequests: () => Promise.resolve({ changeRequests: [] }),
  reviewChangeRequest: vi.fn(),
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

const announceLabel = 'Показывать в анонсах на главной странице';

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

    // The announcement box is off by default.
    expect(screen.getByRole('checkbox', { name: announceLabel })).not.toBeChecked();
    change('Название', '  Олимпиада по физике ');
    change('Дата проведения', '2025-04-01');
    change('Уровень', 'school');
    change('Предмет', 'physics');
    fireEvent.click(screen.getByRole('button', { name: 'Создать событие' }));

    expect(await screen.findByText('Событие создано')).toBeInTheDocument();
    // Only the four old fields: the same body as before BE-32, without any announcement key.
    expect(vi.mocked(organizationApi.createEvent).mock.calls[0][0]).toStrictEqual({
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

  describe('announcement fields (BE-32)', () => {
    const urlLabel = 'Ссылка на регистрацию';

    async function openForm(): Promise<void> {
      vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
      renderOrg();
      await screen.findByText('Событий пока нет. Создайте первое событие');
      change('Название', 'Олимпиада');
      change('Дата проведения', '2025-04-01');
      change('Предмет', 'physics');
    }

    function submitEvent(): void {
      fireEvent.click(screen.getByRole('button', { name: 'Создать событие' }));
    }

    it('sends the filled announcement with trimmed values', async () => {
      vi.mocked(organizationApi.createEvent).mockResolvedValue(makeOrgEvent({ id: 'e9' }));
      await openForm();
      change('Описание', '  Финал для 9–11 классов ');
      change(urlLabel, '  HTTPS://olymp.kz/reg ');
      change('Срок регистрации', '2025-03-20');
      fireEvent.click(screen.getByRole('checkbox', { name: announceLabel }));
      submitEvent();

      expect(await screen.findByText('Событие создано')).toBeInTheDocument();
      expect(vi.mocked(organizationApi.createEvent).mock.calls[0][0]).toStrictEqual({
        title: 'Олимпиада',
        date: '2025-04-01',
        level: 'school',
        subject: 'physics',
        description: 'Финал для 9–11 классов',
        registrationUrl: 'HTTPS://olymp.kz/reg',
        registrationDeadline: '2025-03-20',
        showInAnnouncements: true,
      });
    });

    it('keeps the description and the link without announcing the event when the box is off', async () => {
      vi.mocked(organizationApi.createEvent).mockResolvedValue(makeOrgEvent({ id: 'e9' }));
      await openForm();
      change('Описание', 'Городской тур');
      change(urlLabel, 'https://olymp.kz/reg');
      submitEvent();

      expect(await screen.findByText('Событие создано')).toBeInTheDocument();
      expect(vi.mocked(organizationApi.createEvent).mock.calls[0][0]).toStrictEqual({
        title: 'Олимпиада',
        date: '2025-04-01',
        level: 'school',
        subject: 'physics',
        description: 'Городской тур',
        registrationUrl: 'https://olymp.kz/reg',
      });
    });

    it('refuses an HTTP link under the field before sending and keeps the input', async () => {
      await openForm();
      change('Описание', 'Городской тур');
      change(urlLabel, 'http://olymp.kz/reg');
      fireEvent.click(screen.getByRole('checkbox', { name: announceLabel }));
      submitEvent();

      const url = screen.getByLabelText(urlLabel);
      expect(url).toHaveAccessibleDescription(
        'Только адрес, начинающийся с https:// Укажите полную ссылку, начинающуюся с https://',
      );
      expect(url).toHaveFocus();
      expect(organizationApi.createEvent).not.toHaveBeenCalled();
      expect(url).toHaveValue('http://olymp.kz/reg');
      expect(screen.getByLabelText('Описание')).toHaveValue('Городской тур');
      expect(screen.getByRole('checkbox', { name: announceLabel })).toBeChecked();
      expect(screen.getByLabelText('Название')).toHaveValue('Олимпиада');
    });

    it('422 for registrationUrl shows the error under the link and keeps the input', async () => {
      vi.mocked(organizationApi.createEvent).mockRejectedValue(
        new ApiError(422, 'VALIDATION_ERROR', 'registrationUrl: Must be an absolute https:// URL with a host'),
      );
      await openForm();
      change('Описание', 'Городской тур');
      change(urlLabel, 'https://olymp.kz/reg');
      fireEvent.click(screen.getByRole('checkbox', { name: announceLabel }));
      submitEvent();

      await waitFor(() =>
        expect(screen.getByLabelText(urlLabel)).toHaveAccessibleDescription(
          'Только адрес, начинающийся с https:// Проверьте значение поля',
        ),
      );
      expect(screen.queryByText(/Must be an absolute/)).not.toBeInTheDocument();
      expect(screen.getByLabelText(urlLabel)).toHaveValue('https://olymp.kz/reg');
      expect(screen.getByLabelText('Описание')).toHaveValue('Городской тур');
      expect(screen.getByRole('checkbox', { name: announceLabel })).toBeChecked();
    });

    it('after success clears the announcement fields and unticks the box', async () => {
      vi.mocked(organizationApi.createEvent).mockResolvedValue(makeOrgEvent({ id: 'e9' }));
      await openForm();
      change('Описание', 'Городской тур');
      change(urlLabel, 'https://olymp.kz/reg');
      change('Срок регистрации', '2025-03-20');
      fireEvent.click(screen.getByRole('checkbox', { name: announceLabel }));
      submitEvent();

      expect(await screen.findByText('Событие создано')).toBeInTheDocument();
      expect(screen.getByLabelText('Описание')).toHaveValue('');
      expect(screen.getByLabelText(urlLabel)).toHaveValue('');
      expect(screen.getByLabelText('Срок регистрации')).toHaveValue('');
      expect(screen.getByRole('checkbox', { name: announceLabel })).not.toBeChecked();

      // The next event with only the old fields is not announced.
      change('Название', 'Второй тур');
      change('Дата проведения', '2025-05-01');
      change('Предмет', 'physics');
      submitEvent();
      await waitFor(() => expect(organizationApi.createEvent).toHaveBeenCalledTimes(2));
      expect(vi.mocked(organizationApi.createEvent).mock.calls[1][0]).toStrictEqual({
        title: 'Второй тур',
        date: '2025-05-01',
        level: 'school',
        subject: 'physics',
      });
    });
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
      phone: '+77012345678',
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

  it.each(['87011234567', '+77011234567', '7011234567'])(
    'shows the phone %s as +7 701 123 45 67 and sends +77011234567',
    async (phone) => {
      vi.mocked(organizationApi.createAward).mockResolvedValue(makeOrgAward());
      renderOrg();
      await fillAward();
      change('Телефон участника', phone);
      expect(screen.getByLabelText('Телефон участника')).toHaveValue('+7 701 123 45 67');
      submit();

      await screen.findByText('Награда выдана');
      expect(vi.mocked(organizationApi.createAward).mock.calls[0][1]).toMatchObject({ phone: '+77011234567' });
      expect(screen.getByLabelText('Телефон участника')).toHaveValue('');
    },
  );

  it('does not send an incomplete phone', async () => {
    renderOrg();
    await fillAward();
    change('Телефон участника', '8701123456');
    expect(screen.getByLabelText('Телефон участника')).toHaveValue('+7 701 123 45 6');
    submit();

    expect(screen.getByLabelText('Телефон участника')).toHaveAccessibleDescription(/Проверьте номер телефона/);
    expect(screen.getByLabelText('Телефон участника')).toHaveFocus();
    expect(organizationApi.createAward).not.toHaveBeenCalled();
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

describe('OrganizationPage: edit an award', () => {
  const award = makeOrgAward({
    id: 'a1',
    place: 1,
    documentNumber: 'DOC-1',
    event: { id: 'e1', title: 'Городская олимпиада', date: '2025-03-15' },
  });

  beforeEach(() => {
    vi.resetAllMocks();
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
    useEventsStore.setState({ events: null, loading: false, error: null });
    useSessionStore.setState({ user: makeOrgUser(), checked: true, loading: false, error: null });
    // No events: the "issue an award" form with the same labels is not on the page.
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards: [award] });
  });

  afterEach(() => {
    useLanguageStore.getState().setLanguage('ru');
  });

  async function openEdit(name = 'Диплом · 1 место'): Promise<HTMLElement> {
    const card = await screen.findByRole('article', { name });
    fireEvent.click(within(card).getByRole('button', { name: 'Исправить' }));
    return within(card).getByRole('form', { name: 'Исправить награду' });
  }

  function editField(form: HTMLElement, label: string, value: string): void {
    fireEvent.change(within(form).getByLabelText(label), { target: { value } });
  }

  function save(form: HTMLElement): void {
    fireEvent.click(within(form).getByRole('button', { name: 'Сохранить' }));
  }

  it('active and corrected awards have "Исправить", a revoked one does not', async () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({
      awards: [
        makeOrgAward({ id: 'a1', status: 'active', place: 1 }),
        makeOrgAward({ id: 'a2', status: 'corrected', place: 2 }),
        makeOrgAward({ id: 'a3', status: 'revoked', place: 3 }),
      ],
    });
    renderOrg();

    const active = await screen.findByRole('article', { name: 'Диплом · 1 место' });
    expect(within(active).getByRole('button', { name: 'Исправить' })).toBeInTheDocument();
    const corrected = screen.getByRole('article', { name: 'Диплом · 2 место' });
    expect(within(corrected).getByRole('button', { name: 'Исправить' })).toBeInTheDocument();
    const revoked = screen.getByRole('article', { name: 'Диплом · 3 место' });
    expect(within(revoked).queryByRole('button', { name: 'Исправить' })).not.toBeInTheDocument();
  });

  it('opens the form with the current values; "Отмена" closes it without a request', async () => {
    renderOrg();
    const form = await openEdit();

    expect(within(form).getByLabelText('Место')).toHaveValue('1');
    expect(within(form).getByLabelText('Номер документа')).toHaveValue('DOC-1');
    expect(within(form).getByLabelText('Название события')).toHaveValue('Городская олимпиада');
    // No IIN, phone or participant name in the form.
    expect(within(form).queryByLabelText(/ИИН|Телефон|ФИО/)).not.toBeInTheDocument();

    editField(form, 'Место', '5');
    fireEvent.click(within(form).getByRole('button', { name: 'Отмена' }));

    expect(screen.queryByRole('form', { name: 'Исправить награду' })).not.toBeInTheDocument();
    expect(organizationApi.updateAward).not.toHaveBeenCalled();
    expect(screen.getByRole('article', { name: 'Диплом · 1 место' })).toHaveTextContent('DOC-1');
  });

  it('only one award is edited at a time', async () => {
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({
      awards: [makeOrgAward({ id: 'a1', place: 1 }), makeOrgAward({ id: 'a2', place: 2 })],
    });
    renderOrg();
    await openEdit();

    const other = screen.getByRole('article', { name: 'Диплом · 2 место' });
    expect(within(other).getByRole('button', { name: 'Исправить' })).toBeDisabled();
    expect(screen.getAllByRole('form', { name: 'Исправить награду' })).toHaveLength(1);
  });

  it('sends only the changed fields', async () => {
    vi.mocked(organizationApi.updateAward).mockResolvedValue({ ...award, status: 'corrected', place: null });
    renderOrg();
    const form = await openEdit();
    editField(form, 'Место', '');
    editField(form, 'Номер документа', ' DOC-1 ');
    save(form);

    expect(await screen.findByText('Награда исправлена')).toBeInTheDocument();
    expect(organizationApi.updateAward).toHaveBeenCalledWith('a1', { place: null });
    // Place only: the events are not loaded again.
    expect(organizationApi.getEvents).toHaveBeenCalledTimes(1);
  });

  it('without changes sends nothing and says so', async () => {
    renderOrg();
    const form = await openEdit();
    editField(form, 'Название события', ' Городская олимпиада ');
    save(form);

    const card = screen.getByRole('article', { name: 'Диплом · 1 место' });
    expect(within(card).getByRole('status')).toHaveTextContent('Изменений нет');
    expect(screen.queryByRole('form', { name: 'Исправить награду' })).not.toBeInTheDocument();
    expect(organizationApi.updateAward).not.toHaveBeenCalled();
  });

  it('after 200 the card shows the award from the response and the events are reloaded', async () => {
    const updated = makeOrgAward({
      id: 'a1',
      status: 'corrected',
      place: 2,
      documentNumber: 'DOC-9',
      event: { id: 'e2', title: 'Олимпиада 2', date: '2025-03-15' },
    });
    vi.mocked(organizationApi.updateAward).mockResolvedValue(updated);
    renderOrg();
    const form = await openEdit();
    editField(form, 'Место', '2');
    editField(form, 'Номер документа', 'DOC-9');
    editField(form, 'Название события', ' Олимпиада 2 ');
    save(form);

    const card = await screen.findByRole('article', { name: 'Диплом · 2 место' });
    expect(organizationApi.updateAward).toHaveBeenCalledWith('a1', {
      place: 2,
      documentNumber: 'DOC-9',
      eventTitle: 'Олимпиада 2',
    });
    expect(card).toHaveTextContent('Исправлен');
    expect(within(card).getByText('Исправлен')).toHaveClass('bg-yellow-100');
    expect(card).toHaveTextContent('DOC-9');
    expect(card).toHaveTextContent('Олимпиада 2');
    expect(within(card).getByRole('status')).toHaveTextContent('Награда исправлена');
    expect(screen.queryByRole('form', { name: 'Исправить награду' })).not.toBeInTheDocument();
    await waitFor(() => expect(organizationApi.getEvents).toHaveBeenCalledTimes(2));
    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(1);
  });

  it('a new event title resets the award form to the newest event', async () => {
    const newest = makeOrgEvent({ id: 'e9', title: 'Весенний турнир', date: '2025-04-20' });
    const old = makeOrgEvent({ id: 'e1', title: 'Городская олимпиада', date: '2025-03-15' });
    const moved = makeOrgEvent({ id: 'e2', title: 'Олимпиада 2', date: '2025-03-15' });
    vi.mocked(organizationApi.getEvents)
      .mockResolvedValueOnce({ events: [newest, old] })
      .mockResolvedValueOnce({ events: [newest, moved, old] });
    vi.mocked(organizationApi.updateAward).mockResolvedValue(
      makeOrgAward({
        id: 'a1',
        status: 'corrected',
        place: 1,
        documentNumber: 'DOC-1',
        event: { id: 'e2', title: 'Олимпиада 2', date: '2025-03-15' },
      }),
    );
    renderOrg();

    const issueForm = await screen.findByRole('form', { name: 'Выдать награду' });
    fireEvent.change(within(issueForm).getByLabelText('Событие'), { target: { value: 'e1' } });
    fireEvent.change(within(issueForm).getByLabelText('ИИН участника'), { target: { value: '080101500125' } });
    expect(within(issueForm).getByLabelText('Событие')).toHaveValue('e1');
    expect(within(issueForm).getByLabelText('ИИН участника')).toHaveValue('080101500125');

    const form = await openEdit();
    editField(form, 'Название события', 'Олимпиада 2');
    save(form);

    await waitFor(() => expect(organizationApi.getEvents).toHaveBeenCalledTimes(2));
    const current = await screen.findByRole('form', { name: 'Выдать награду' });
    const eventSelect = within(current).getByLabelText('Событие');
    await waitFor(() => expect(within(eventSelect).getAllByRole('option')).toHaveLength(3));
    expect(eventSelect).toHaveValue('e9');
    expect(within(eventSelect).getByRole('option', { name: 'Олимпиада 2 (15.03.2025)' })).toBeInTheDocument();
    expect(within(current).getByLabelText('ИИН участника')).toHaveValue('');
  });

  it.each([
    ['Номер документа', '  ', 'Заполните это поле'],
    ['Место', '0', 'Место должно быть целым числом больше нуля'],
    ['Место', '1.5', 'Место должно быть целым числом больше нуля'],
    ['Название события', 'а'.repeat(256), 'Не больше 255 символов'],
    ['Номер документа', 'D'.repeat(101), 'Не больше 100 символов'],
  ])('checks %s = %j before sending', async (label, value, text) => {
    renderOrg();
    const form = await openEdit();
    editField(form, label, value);
    save(form);

    const input = within(form).getByLabelText(label);
    expect(input).toHaveAccessibleDescription(expect.stringContaining(text));
    expect(input).toHaveFocus();
    expect(organizationApi.updateAward).not.toHaveBeenCalled();
  });

  it('422 shows the errors under the fields named by the server and keeps the input', async () => {
    vi.mocked(organizationApi.updateAward).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'documentNumber: Too long; eventTitle: Too long'),
    );
    renderOrg();
    const form = await openEdit();
    editField(form, 'Номер документа', 'DOC-2');
    editField(form, 'Название события', 'Олимпиада 2');
    save(form);

    await waitFor(() =>
      expect(within(form).getByLabelText('Номер документа')).toHaveAccessibleDescription('Проверьте значение поля'),
    );
    expect(within(form).getByLabelText('Название события')).toHaveAccessibleDescription('Проверьте значение поля');
    expect(within(form).getByLabelText('Место')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(/Too long/)).not.toBeInTheDocument();
    expect(within(form).getByLabelText('Номер документа')).toHaveValue('DOC-2');
  });

  it('AWARD_EXISTS is shown under the document number', async () => {
    vi.mocked(organizationApi.updateAward).mockRejectedValue(new ApiError(409, 'AWARD_EXISTS', 'exists'));
    renderOrg();
    const form = await openEdit();
    editField(form, 'Номер документа', 'DOC-2');
    save(form);

    await waitFor(() =>
      expect(within(form).getByLabelText('Номер документа')).toHaveAccessibleDescription(
        'Награда с таким номером документа уже есть у вашей организации',
      ),
    );
    expect(within(form).getByLabelText('Номер документа')).toHaveValue('DOC-2');
  });

  it.each([
    ['AWARD_REVOKED', 409, 'Награда отозвана, её нельзя исправить. Список обновлён'],
    ['NOT_FOUND', 404, 'Награда не найдена. Список обновлён'],
  ] as const)('%s closes the form, shows the text above the list and reloads it', async (code, status, text) => {
    vi.mocked(organizationApi.updateAward).mockRejectedValue(new ApiError(status, code, 'server text'));
    vi.mocked(organizationApi.getOrganizationAwards)
      .mockResolvedValueOnce({ awards: [award] })
      .mockResolvedValueOnce({ awards: [{ ...award, status: 'revoked' }] });
    renderOrg();
    const form = await openEdit();
    editField(form, 'Место', '2');
    save(form);

    expect(await within(awardsSection()).findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    await waitFor(() => expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(2));
    const card = await screen.findByRole('article', { name: 'Диплом · 1 место' });
    expect(card).toHaveTextContent('Отозван');
    expect(within(card).queryByRole('button', { name: 'Исправить' })).not.toBeInTheDocument();
    expect(within(awardsSection()).getByRole('alert')).toHaveTextContent(text);
  });

  it.each([
    ['ORGANIZATION_NOT_VERIFIED', 403, notVerifiedText],
    ['FORBIDDEN', 403, /Эта страница доступна только организациям/],
    ['INTERNAL_ERROR', 500, /Ошибка на сервере/],
  ] as const)('%s is shown above the buttons and the input stays', async (code, status, text) => {
    vi.mocked(organizationApi.updateAward).mockRejectedValue(new ApiError(status, code, 'server text'));
    renderOrg();
    const form = await openEdit();
    editField(form, 'Место', '3');
    save(form);

    expect(await within(form).findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(within(form).getByLabelText('Место')).toHaveValue('3');
    expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(1);
  });

  it('a double click sends one request; both buttons are disabled while it runs', async () => {
    vi.mocked(organizationApi.updateAward).mockReturnValue(new Promise(() => undefined));
    renderOrg();
    const form = await openEdit();
    editField(form, 'Место', '2');
    const button = within(form).getByRole('button', { name: 'Сохранить' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(organizationApi.updateAward).toHaveBeenCalledTimes(1);
    expect(within(form).getByRole('button', { name: 'Сохраняется…' })).toBeDisabled();
    expect(within(form).getByRole('button', { name: 'Отмена' })).toBeDisabled();
  });

  it('works in Kazakh', async () => {
    useLanguageStore.getState().setLanguage('kk');
    vi.mocked(organizationApi.updateAward).mockResolvedValue({ ...award, status: 'corrected', place: 2 });
    renderOrg();

    const card = await screen.findByRole('article', { name: 'Диплом · 1 орын' });
    fireEvent.click(within(card).getByRole('button', { name: 'Түзету' }));
    const form = within(card).getByRole('form', { name: 'Марапатты түзету' });
    expect(within(form).getByLabelText('Құжат нөмірі')).toHaveValue('DOC-1');
    expect(within(form).getByLabelText('Іс-шара атауы')).toHaveValue('Городская олимпиада');
    expect(within(form).getByRole('button', { name: 'Болдырмау' })).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Орын'), { target: { value: '2' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Сақтау' }));

    expect(await screen.findByText('Марапат түзетілді')).toBeInTheDocument();
    expect(screen.getByRole('article', { name: /Диплом/ })).toHaveTextContent('Түзетілген');
  });
});

describe('OrganizationPage: my change requests (FE-22)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
    useEventsStore.setState({ events: null, loading: false, error: null });
    useChangeRequestsStore.setState({ requests: null, loading: false, error: null });
    vi.mocked(organizationApi.getEvents).mockResolvedValue({ events: [] });
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards: [] });
  });

  it('shows "Мои заявки" under the issued awards for a verified organization', async () => {
    useSessionStore.setState({ user: makeOrgUser(), checked: true, loading: false, error: null });
    renderOrg();

    const section = await screen.findByRole('region', { name: 'Мои заявки' });
    expect(await within(section).findByText('Заявок пока нет')).toBeInTheDocument();
  });

  it('has no "Мои заявки" for an organization that is not verified', () => {
    useSessionStore.setState({ user: makeOrgUser('pending'), checked: true, loading: false, error: null });
    renderOrg();

    expect(screen.queryByRole('region', { name: 'Мои заявки' })).not.toBeInTheDocument();
    expect(useChangeRequestsStore.getState().loading).toBe(false);
  });
});
