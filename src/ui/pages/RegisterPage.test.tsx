import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../../api/auth';
import { ApiError } from '../../api/http';
import { routes } from '../../router';
import { useAdminOrganizationsStore } from '../../stores/adminOrganizationsStore';
import { useAwardsStore } from '../../stores/awardsStore';
import { useEventsStore } from '../../stores/eventsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { useOrganizationStore } from '../../stores/organizationStore';
import { useSessionStore } from '../../stores/sessionStore';
import type { OtpSentResponse } from '../../types/api';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

function renderAt(path: string): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

function type(label: string | RegExp, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillValidForm(): void {
  type('ИИН', '080101500125');
  type('Фамилия', ' Иванов ');
  type('Имя', 'Иван');
  type('Отчество', 'Иванович');
  type('Телефон', '+7 701 234 56 78');
  type('Пароль', 'secret123');
  fireEvent.click(screen.getByLabelText(/согласен/));
}

const submitButton = (): HTMLElement => screen.getByRole('button', { name: 'Получить SMS-код' });

describe('RegisterPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('finds every field by its label, with hints and autocomplete', () => {
    renderAt('/register');

    expect(screen.getByLabelText('ИИН')).toHaveAccessibleDescription(/12 цифр/);
    expect(screen.getByLabelText('Фамилия')).toHaveAttribute('autocomplete', 'family-name');
    expect(screen.getByLabelText('Имя')).toBeInTheDocument();
    expect(screen.getByLabelText('Отчество')).toBeInTheDocument();
    expect(screen.getByLabelText('Телефон')).toHaveAttribute('autocomplete', 'tel');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText(/согласен/)).not.toBeChecked();
  });

  it('shows field errors linked to the fields and does not call the API', () => {
    renderAt('/register');
    type('ИИН', '12345678901');
    fireEvent.click(submitButton());

    const iin = screen.getByLabelText('ИИН');
    expect(iin).toHaveAttribute('aria-invalid', 'true');
    expect(iin).toHaveAccessibleDescription(/ИИН должен состоять из 12 цифр/);
    expect(iin).toHaveFocus();
    expect(screen.getByLabelText('Фамилия')).toHaveAccessibleDescription(/Заполните это поле/);
    expect(screen.getByLabelText(/согласен/)).toHaveAccessibleDescription(/Без согласия/);
    expect(authApi.registerStudent).not.toHaveBeenCalled();
  });

  it.each([
    ['080101500123', 'wrong check digit'],
    ['080101000125', 'digit 7 is 0'],
    ['080231500125', '31 February'],
  ])('rejects the IIN %s (%s) under the field and does not call the API', (iin) => {
    renderAt('/register');
    fillValidForm();
    type('ИИН', iin);
    fireEvent.click(submitButton());

    const field = screen.getByLabelText('ИИН');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/Проверьте ИИН: такого номера не существует/);
    expect(field).toHaveFocus();
    expect(authApi.registerStudent).not.toHaveBeenCalled();
  });

  it('sends the form once the IIN is fixed', async () => {
    // Never answers, so the page stays on /register for the last check (no race with navigation).
    vi.mocked(authApi.registerStudent).mockReturnValue(new Promise(() => undefined));
    renderAt('/register');
    fillValidForm();
    type('ИИН', '080101500123');
    fireEvent.click(submitButton());
    expect(authApi.registerStudent).not.toHaveBeenCalled();

    type('ИИН', '080101500125');
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(authApi.registerStudent).toHaveBeenCalledWith(
        expect.objectContaining({ iin: '080101500125' }),
      ),
    );
    expect(screen.getByLabelText('ИИН')).not.toHaveAttribute('aria-invalid');
  });

  it('does not send the form without consent and shows the error under the checkbox', () => {
    renderAt('/register');
    fillValidForm();
    fireEvent.click(screen.getByRole('checkbox', { name: /согласен/ }));
    fireEvent.click(submitButton());

    const consent = screen.getByRole('checkbox', { name: /согласен/ });
    expect(consent).not.toBeChecked();
    expect(consent).toHaveAttribute('aria-invalid', 'true');
    expect(consent).toHaveAccessibleDescription(
      'Без согласия на обработку данных регистрация невозможна',
    );
    expect(consent).toHaveFocus();
    expect(authApi.registerStudent).not.toHaveBeenCalled();
  });

  it('sends consent: true when the checkbox is ticked', async () => {
    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    renderAt('/register');
    fillValidForm();
    expect(screen.getByRole('checkbox', { name: /согласен/ })).toBeChecked();
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(authApi.registerStudent).toHaveBeenCalledWith(
        expect.objectContaining({ consent: true }),
      ),
    );
  });

  it('sends fullName from three parts and opens /register/otp with the otpId only', async () => {
    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    const router = renderAt('/register');
    fillValidForm();
    fireEvent.click(submitButton());

    await waitFor(() => expect(router.state.location.pathname).toBe('/register/otp'));
    expect(authApi.registerStudent).toHaveBeenCalledWith({
      iin: '080101500125',
      fullName: 'Иванов Иван Иванович',
      phone: '+77012345678',
      password: 'secret123',
      locale: 'ru',
      consent: true,
    });
    expect(router.state.location.state).toEqual({ otpId: 'otp-1' });
  });

  it('leaves out an empty middle name', async () => {
    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    renderAt('/register');
    fillValidForm();
    type('Отчество', '  ');
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(authApi.registerStudent).toHaveBeenCalledWith(
        expect.objectContaining({ fullName: 'Иванов Иван' }),
      ),
    );
  });

  it.each(['87011234567', '+77011234567', '7011234567'])(
    'shows the phone %s as +7 701 123 45 67 and sends +77011234567',
    async (phone) => {
      vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
      renderAt('/register');
      fillValidForm();
      type('Телефон', phone);
      expect(screen.getByLabelText('Телефон')).toHaveValue('+7 701 123 45 67');
      fireEvent.click(submitButton());

      await waitFor(() =>
        expect(authApi.registerStudent).toHaveBeenCalledWith(expect.objectContaining({ phone: '+77011234567' })),
      );
    },
  );

  it('formats a phone while digits are deleted and does not send an incomplete one', () => {
    renderAt('/register');
    fillValidForm();
    type('Телефон', '87011234567');
    type('Телефон', '+7 701 123 45 6');
    expect(screen.getByLabelText('Телефон')).toHaveValue('+7 701 123 45 6');
    fireEvent.click(submitButton());

    const phone = screen.getByLabelText('Телефон');
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(phone).toHaveAccessibleDescription(/Нужен номер Казахстана/);
    expect(phone).toHaveFocus();
    expect(authApi.registerStudent).not.toHaveBeenCalled();
  });

  it.each([
    ['an extra digit', '+7 701 123 45 679', '+7 701 123 45 67 9'],
    ['another country code', '+998 90 123 45 67', '+998901234567'],
  ])('shows %s as entered, with an error, and does not send it', (_case, entered, shown) => {
    renderAt('/register');
    fillValidForm();
    type('Телефон', entered);
    expect(screen.getByLabelText('Телефон')).toHaveValue(shown);
    fireEvent.click(submitButton());

    const phone = screen.getByLabelText('Телефон');
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(phone).toHaveAccessibleDescription(/Нужен номер Казахстана: \+7 и 10 цифр/);
    expect(phone).toHaveFocus();
    expect(authApi.registerStudent).not.toHaveBeenCalled();
  });

  it('links to /privacy next to the consent in a new tab without ticking it or losing the data', () => {
    const router = renderAt('/register');
    type('ИИН', '080101500125');
    type('Фамилия', 'Иванов');
    type('Телефон', '87011234567');

    const link = screen.getByRole('link', { name: 'Как мы используем данные (откроется в новой вкладке)' });
    expect(link).toHaveAttribute('href', '/privacy');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    fireEvent.click(link);

    expect(screen.getByRole('checkbox', { name: /согласен/ })).not.toBeChecked();
    expect(router.state.location.pathname).toBe('/register');
    expect(screen.getByLabelText('ИИН')).toHaveValue('080101500125');
    expect(screen.getByLabelText('Фамилия')).toHaveValue('Иванов');
    expect(screen.getByLabelText('Телефон')).toHaveValue('+7 701 123 45 67');
  });

  it.each([
    ['VALIDATION_ERROR', 422, 'Проверьте правильность заполнения полей'],
    ['TOO_MANY_REQUESTS', 429, 'Слишком много запросов. Подождите немного и попробуйте снова'],
  ])('shows the server error %s', async (code, status, text) => {
    vi.mocked(authApi.registerStudent).mockRejectedValue(new ApiError(status, code, 'server text'));
    renderAt('/register');
    fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it('cannot be sent twice while the request runs', async () => {
    let resolve: (value: OtpSentResponse) => void = () => undefined;
    vi.mocked(authApi.registerStudent).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const router = renderAt('/register');
    fillValidForm();
    const form = submitButton().closest('form');
    if (form === null) throw new Error('form not found');

    fireEvent.click(submitButton());
    fireEvent.click(submitButton());
    fireEvent.submit(form);

    expect(submitButton()).toBeDisabled();
    expect(authApi.registerStudent).toHaveBeenCalledTimes(1);

    resolve({ otpId: 'otp-1' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/register/otp'));
  });
});

// Born 15 May 2010: under 18 on the fixed test day. 080101500125 (fillValidForm) is an adult.
const MINOR_IIN = '100515550011';
const ADULT_IIN = '080101500125';
const STUDENT_CONSENT = 'Я согласен(на) на сбор и обработку моих персональных данных';
const GUARDIAN_CONSENT = 'Родитель или опекун согласен на обработку персональных данных';

const guardianBlock = (): HTMLElement | null =>
  screen.queryByRole('group', { name: 'Согласие родителя или опекуна' });

function fillGuardian(): void {
  type('ФИО опекуна', ' Иванова Мария ');
  fireEvent.change(screen.getByRole('combobox', { name: 'Кем приходится' }), {
    target: { value: 'mother' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: GUARDIAN_CONSENT }));
}

function sentBody(): Record<string, unknown> {
  const call = vi.mocked(authApi.registerStudent).mock.calls[0];
  if (call === undefined) throw new Error('registerStudent was not called');
  return { ...call[0] };
}

describe('RegisterPage guardian block (FR-11, UC-1 A6)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Only Date is faked, so waitFor and promises keep real timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
    useLanguageStore.setState({ language: 'ru' });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows no block for an adult and sends no guardian fields', async () => {
    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    renderAt('/register');
    fillValidForm();
    expect(guardianBlock()).not.toBeInTheDocument();

    fireEvent.click(submitButton());

    await waitFor(() => expect(authApi.registerStudent).toHaveBeenCalledTimes(1));
    const body = sentBody();
    expect(body).not.toHaveProperty('guardianFullName');
    expect(body).not.toHaveProperty('guardianRelation');
    expect(body).not.toHaveProperty('guardianConsent');
  });

  it('shows no block while the IIN is incomplete', () => {
    renderAt('/register');
    type('ИИН', MINOR_IIN.slice(0, 11));
    expect(guardianBlock()).not.toBeInTheDocument();
  });

  it('shows the block for a minor and does not send it empty', () => {
    renderAt('/register');
    fillValidForm();
    type('ИИН', MINOR_IIN);

    const block = guardianBlock();
    expect(block).toBeInTheDocument();
    fireEvent.click(submitButton());

    const fullName = screen.getByLabelText('ФИО опекуна');
    expect(fullName).toHaveAttribute('aria-invalid', 'true');
    expect(fullName).toHaveAccessibleDescription('Заполните это поле');
    expect(fullName).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Кем приходится' })).toHaveAccessibleDescription(
      'Выберите, кем приходится опекун',
    );
    expect(screen.getByRole('checkbox', { name: GUARDIAN_CONSENT })).toHaveAccessibleDescription(
      'Без согласия родителя или опекуна регистрация невозможна',
    );
    expect(authApi.registerStudent).not.toHaveBeenCalled();
  });

  it.each([
    ['ФИО опекуна', 'guardianFullName'],
    ['Кем приходится', 'guardianRelation'],
    [GUARDIAN_CONSENT, 'guardianConsent'],
  ])('does not send the form when only "%s" is missing', (label) => {
    renderAt('/register');
    fillValidForm();
    type('ИИН', MINOR_IIN);
    fillGuardian();
    if (label === 'ФИО опекуна') type(label, '  ');
    if (label === 'Кем приходится') {
      fireEvent.change(screen.getByRole('combobox', { name: label }), { target: { value: '' } });
    }
    if (label === GUARDIAN_CONSENT) fireEvent.click(screen.getByRole('checkbox', { name: label }));

    fireEvent.click(submitButton());

    expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(label)).toHaveFocus();
    expect(authApi.registerStudent).not.toHaveBeenCalled();
  });

  it('sends the three guardian fields for a minor', async () => {
    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    const router = renderAt('/register');
    fillValidForm();
    type('ИИН', MINOR_IIN);
    fillGuardian();
    fireEvent.click(submitButton());

    await waitFor(() => expect(router.state.location.pathname).toBe('/register/otp'));
    expect(authApi.registerStudent).toHaveBeenCalledWith({
      iin: MINOR_IIN,
      fullName: 'Иванов Иван Иванович',
      phone: '+77012345678',
      password: 'secret123',
      locale: 'ru',
      consent: true,
      guardianFullName: 'Иванова Мария',
      guardianRelation: 'mother',
      guardianConsent: true,
    });
  });

  it('hides and clears the block when the IIN changes to an adult', async () => {
    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    renderAt('/register');
    fillValidForm();
    type('ИИН', MINOR_IIN);
    fillGuardian();

    type('ИИН', ADULT_IIN);
    expect(guardianBlock()).not.toBeInTheDocument();

    type('ИИН', MINOR_IIN);
    expect(screen.getByLabelText('ФИО опекуна')).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Кем приходится' })).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: GUARDIAN_CONSENT })).not.toBeChecked();

    fillGuardian();
    type('ИИН', ADULT_IIN);
    fireEvent.click(submitButton());

    await waitFor(() => expect(authApi.registerStudent).toHaveBeenCalledTimes(1));
    const body = sentBody();
    expect(body).not.toHaveProperty('guardianFullName');
    expect(body).not.toHaveProperty('guardianRelation');
    expect(body).not.toHaveProperty('guardianConsent');
  });

  it('shows the block with errors when the server names guardian fields in a 422', async () => {
    vi.mocked(authApi.registerStudent).mockRejectedValue(
      new ApiError(
        422,
        'VALIDATION_ERROR',
        'guardianFullName: Guardian full name is required; guardianConsent: Guardian consent is required',
      ),
    );
    renderAt('/register');
    fillValidForm();
    expect(guardianBlock()).not.toBeInTheDocument();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('group', { name: 'Согласие родителя или опекуна' })).toBeInTheDocument();
    const fullName = screen.getByLabelText('ФИО опекуна');
    expect(fullName).toHaveAccessibleDescription('Заполните это поле');
    await waitFor(() => expect(fullName).toHaveFocus());
    expect(screen.getByRole('checkbox', { name: GUARDIAN_CONSENT })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox', { name: 'Кем приходится' })).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    fillGuardian();
    fireEvent.click(submitButton());
    await waitFor(() => expect(authApi.registerStudent).toHaveBeenCalledTimes(2));
    expect(sentBody()).not.toHaveProperty('guardianFullName');
    expect(vi.mocked(authApi.registerStudent).mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({ guardianFullName: 'Иванова Мария', guardianConsent: true }),
    );
  });

  it('keeps the old behavior for a 422 about other fields', async () => {
    vi.mocked(authApi.registerStudent).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'phone: Invalid phone'),
    );
    renderAt('/register');
    fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте правильность заполнения полей');
    expect(guardianBlock()).not.toBeInTheDocument();
  });

  it('shows the block in Kazakh', () => {
    useLanguageStore.setState({ language: 'kk' });
    renderAt('/register');
    type('ЖСН', MINOR_IIN);

    expect(screen.getByRole('group', { name: 'Ата-ананың немесе қамқоршының келісімі' })).toBeInTheDocument();
    expect(screen.getByLabelText('Қамқоршының аты-жөні')).toBeInTheDocument();
    const relation = screen.getByRole('combobox', { name: 'Кім болып келеді' });
    expect(within(relation).getByRole('option', { name: 'Анасы' })).toHaveValue('mother');
    expect(within(relation).getByRole('option', { name: 'Әкесі' })).toHaveValue('father');
    expect(within(relation).getByRole('option', { name: 'Заңды өкілі' })).toHaveValue('guardian');
    expect(
      screen.getByRole('checkbox', { name: 'Ата-ана немесе қамқоршы дербес деректерді өңдеуге келіседі' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('ФИО опекуна')).not.toBeInTheDocument();
  });

  it('keeps the guardian name out of stores, router state and storage', async () => {
    vi.mocked(authApi.registerStudent).mockResolvedValue({ otpId: 'otp-1' });
    const router = renderAt('/register');
    fillValidForm();
    type('ИИН', MINOR_IIN);
    fillGuardian();
    expect(screen.getByRole('checkbox', { name: STUDENT_CONSENT })).toBeChecked();
    fireEvent.click(submitButton());

    await waitFor(() => expect(router.state.location.pathname).toBe('/register/otp'));
    expect(router.state.location.state).toEqual({ otpId: 'otp-1' });
    const stores = [
      useSessionStore.getState(),
      useLanguageStore.getState(),
      useAwardsStore.getState(),
      useEventsStore.getState(),
      useOrganizationStore.getState(),
      useAdminOrganizationsStore.getState(),
    ];
    for (const state of stores) {
      expect(JSON.stringify(state)).not.toContain('Мария');
      expect(JSON.stringify(state)).not.toContain('mother');
    }
    const storage = JSON.stringify({ ...localStorage, ...sessionStorage });
    expect(storage).not.toContain('Мария');
  });
});
