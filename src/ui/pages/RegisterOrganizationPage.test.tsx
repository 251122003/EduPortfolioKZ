import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http';
import * as registrationApi from '../../api/organizationRegistration';
import { kk } from '../../i18n/kk';
import { routes } from '../../router';
import { useAdminOrganizationsStore } from '../../stores/adminOrganizationsStore';
import { useAwardsStore } from '../../stores/awardsStore';
import { useEventsStore } from '../../stores/eventsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { useOrganizationStore } from '../../stores/organizationStore';
import { useSessionStore } from '../../stores/sessionStore';
import type { OrganizationRegisteredResponse } from '../../types/api';

vi.mock('../../api/organizationRegistration', () => ({
  registerOrganization: vi.fn(),
}));

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

const PASSWORD = 'very-secret-pass';

function renderPage(): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: ['/register/organization'] });
  render(<RouterProvider router={router} />);
  return router;
}

function type(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillValidForm(): void {
  type('Название организации', ' Школа №1 ');
  type('БИН', '123456789012');
  fireEvent.change(screen.getByLabelText('Тип организации'), { target: { value: 'university' } });
  type('Контактное лицо', ' Директор Иванова А., school1.kz ');
  type('Email сотрудника', ' Staff@School.kz ');
  type('Пароль', PASSWORD);
}

const submitButton = (): HTMLElement => screen.getByRole('button', { name: 'Отправить заявку' });

describe('RegisterOrganizationPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    useLanguageStore.setState({ language: 'ru' });
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('finds every field by its label', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Регистрация организации' })).toBeInTheDocument();
    expect(screen.getByLabelText('Название организации')).toHaveAttribute('autocomplete', 'organization');
    expect(screen.getByLabelText('БИН')).toHaveAccessibleDescription('12 цифр');
    const select = screen.getByRole('combobox', { name: 'Тип организации' });
    expect(select).toHaveValue('school');
    expect(screen.getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual([
      'school',
      'university',
      'organizer',
      'other',
    ]);
    expect(screen.getByLabelText('Контактное лицо')).toHaveAccessibleDescription(/не указывайте/i);
    expect(screen.getByLabelText('Email сотрудника')).toHaveAttribute('type', 'email');
  });

  it('sends the request and shows the success text with a link to login', async () => {
    vi.mocked(registrationApi.registerOrganization).mockResolvedValue({ id: 'o1', status: 'pending' });
    renderPage();
    fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Заявка отправлена. Дождитесь подтверждения администратором',
    );
    expect(registrationApi.registerOrganization).toHaveBeenCalledWith({
      name: 'Школа №1',
      bin: '123456789012',
      type: 'university',
      contact: 'Директор Иванова А., school1.kz',
      email: 'Staff@School.kz',
      password: PASSWORD,
    });
    expect(screen.getByRole('link', { name: 'Перейти ко входу' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('button', { name: 'Отправить заявку' })).not.toBeInTheDocument();
  });

  it('checks the fields on the client and does not call the API', () => {
    renderPage();
    fillValidForm();
    type('БИН', '12345');
    type('Контактное лицо', 'Директор, +7 701 234 56 78');
    type('Email сотрудника', 'not-an-email');
    type('Пароль', 'short');
    fireEvent.click(submitButton());

    const bin = screen.getByLabelText('БИН');
    expect(bin).toHaveAttribute('aria-invalid', 'true');
    expect(bin).toHaveAccessibleDescription(/БИН должен состоять из 12 цифр/);
    expect(bin).toHaveFocus();
    expect(screen.getByLabelText('Контактное лицо')).toHaveAccessibleDescription(
      /Не указывайте номер телефона в контакте/,
    );
    expect(screen.getByLabelText('Email сотрудника')).toHaveAccessibleDescription(/корректный email/);
    expect(screen.getByLabelText('Пароль')).toHaveAccessibleDescription(/не короче 8 символов/);
    expect(registrationApi.registerOrganization).not.toHaveBeenCalled();
  });

  it('shows required errors for empty fields', () => {
    renderPage();
    fireEvent.click(submitButton());

    expect(screen.getByLabelText('Название организации')).toHaveAccessibleDescription(/Заполните это поле/);
    expect(screen.getByLabelText('Название организации')).toHaveFocus();
    expect(screen.getByLabelText('Контактное лицо')).toHaveAccessibleDescription(/Заполните это поле/);
    expect(registrationApi.registerOrganization).not.toHaveBeenCalled();
  });

  it('shows 422 errors under the named fields and keeps the data', async () => {
    vi.mocked(registrationApi.registerOrganization).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'bin: BIN must be 12 digits; contact: Contact must not contain a phone number'),
    );
    renderPage();
    fillValidForm();
    fireEvent.click(submitButton());

    await waitFor(() => expect(screen.getByLabelText('БИН')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByLabelText('БИН')).toHaveAccessibleDescription(/Проверьте значение поля/);
    expect(screen.getByLabelText('Контактное лицо')).toHaveAccessibleDescription(/Проверьте значение поля/);
    expect(screen.getByLabelText('Email сотрудника')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(/must be 12 digits/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Название организации')).toHaveValue(' Школа №1 ');
    expect(screen.getByLabelText('БИН')).toHaveValue('123456789012');
    expect(screen.getByLabelText('Пароль')).toHaveValue(PASSWORD);
  });

  it('shows a 422 without known fields above the button', async () => {
    vi.mocked(registrationApi.registerOrganization).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'body: Invalid input'),
    );
    renderPage();
    fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте правильность заполнения полей');
  });

  it('shows 409 ORGANIZATION_BIN_EXISTS under the BIN', async () => {
    vi.mocked(registrationApi.registerOrganization).mockRejectedValue(
      new ApiError(409, 'ORGANIZATION_BIN_EXISTS', 'server text'),
    );
    renderPage();
    fillValidForm();
    fireEvent.click(submitButton());

    await waitFor(() => expect(screen.getByLabelText('БИН')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByLabelText('БИН')).toHaveAccessibleDescription(
      /Организация с таким БИН уже зарегистрирована/,
    );
    expect(screen.getByLabelText('БИН')).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });

  it('shows 409 LOGIN_EXISTS under the email', async () => {
    vi.mocked(registrationApi.registerOrganization).mockRejectedValue(
      new ApiError(409, 'LOGIN_EXISTS', 'server text'),
    );
    renderPage();
    fillValidForm();
    fireEvent.click(submitButton());

    const email = screen.getByLabelText('Email сотрудника');
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(email).toHaveAccessibleDescription(/Этот email уже используется/);
    // An email input drops surrounding spaces itself (browser value sanitization).
    expect(email).toHaveValue('Staff@School.kz');
    expect(screen.getByLabelText('БИН')).not.toHaveAttribute('aria-invalid');
  });

  it('shows 429 above the button and lets the user try again', async () => {
    vi.mocked(registrationApi.registerOrganization).mockRejectedValue(
      new ApiError(429, 'TOO_MANY_REQUESTS', 'server text'),
    );
    renderPage();
    fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Слишком много запросов. Подождите немного и попробуйте снова',
    );
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
    expect(screen.getByLabelText('БИН')).toHaveValue('123456789012');
  });

  it('shows a general text for an unexpected error', async () => {
    vi.mocked(registrationApi.registerOrganization).mockRejectedValue(new Error('boom'));
    renderPage();
    fillValidForm();
    fireEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Что-то пошло не так');
  });

  it('cannot be sent twice while the request runs', async () => {
    let resolve: (value: OrganizationRegisteredResponse) => void = () => undefined;
    vi.mocked(registrationApi.registerOrganization).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    renderPage();
    fillValidForm();
    const form = submitButton().closest('form');
    if (form === null) throw new Error('form not found');

    fireEvent.click(submitButton());
    fireEvent.click(submitButton());
    fireEvent.submit(form);

    expect(submitButton()).toBeDisabled();
    expect(registrationApi.registerOrganization).toHaveBeenCalledTimes(1);

    resolve({ id: 'o1', status: 'pending' });
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  it('never shows the password and keeps it out of the stores', async () => {
    vi.mocked(registrationApi.registerOrganization).mockRejectedValue(
      new ApiError(429, 'TOO_MANY_REQUESTS', 'server text'),
    );
    renderPage();
    fillValidForm();

    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'password');
    fireEvent.click(submitButton());
    await screen.findByRole('alert');

    expect(document.body.textContent).not.toContain(PASSWORD);
    const stores = [
      useSessionStore,
      useLanguageStore,
      useAwardsStore,
      useEventsStore,
      useOrganizationStore,
      useAdminOrganizationsStore,
    ].map((store) => JSON.stringify(store.getState()));
    for (const state of stores) {
      expect(state).not.toContain(PASSWORD);
      expect(state).not.toContain('123456789012');
      expect(state).not.toContain('Staff@School.kz');
    }
  });

  it('switches the page to Kazakh', () => {
    renderPage();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));

    expect(
      screen.getByRole('heading', { level: 1, name: kk.pages.registerOrganization }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(kk.organizationRegister.bin)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: kk.organizationRegister.types.university })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: kk.organizationRegister.submit })).toBeInTheDocument();
  });
});
