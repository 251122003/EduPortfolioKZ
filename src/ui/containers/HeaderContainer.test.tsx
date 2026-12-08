import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLanguageStore } from '../../stores/languageStore';
import { useSessionStore } from '../../stores/sessionStore';
import { adminUser } from '../../test/admin';
import { makeOrgUser } from '../../test/organization';
import type { MeResponse } from '../../types/api';
import { HeaderContainer } from './HeaderContainer';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

const student: MeResponse = {
  userId: 'u1',
  role: 'student',
  locale: 'ru',
  studentId: 's1',
  organization: null,
  fullName: null,
};

const cabinetNames = ['Мой профиль', 'Кабинет организации', 'Админ-панель'];

function renderHeader(): HTMLElement {
  render(
    <MemoryRouter>
      <HeaderContainer />
    </MemoryRouter>,
  );
  return screen.getByRole('navigation', { name: 'Основная навигация' });
}

describe('HeaderContainer', () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: 'ru' });
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('shows Login and no link to an own area for a guest', () => {
    const nav = within(renderHeader());

    expect(nav.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login');
    for (const name of cabinetNames) {
      expect(nav.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it.each([
    ['student', student, 'Мой профиль', '/me'],
    ['organization', makeOrgUser(), 'Кабинет организации', '/org'],
    ['admin', adminUser, 'Админ-панель', '/admin'],
  ])('shows exactly one link to the own area for a %s', (_role, user, name, path) => {
    useSessionStore.setState({ user });
    const nav = within(renderHeader());

    expect(nav.getByRole('link', { name })).toHaveAttribute('href', path);
    for (const other of cabinetNames.filter((item) => item !== name)) {
      expect(nav.queryByRole('link', { name: other })).not.toBeInTheDocument();
    }
    expect(nav.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
    expect(nav.queryByRole('link', { name: 'Войти' })).not.toBeInTheDocument();
  });

  it('shows the guest header without an error while the session is loading', () => {
    useSessionStore.setState({ user: null, checked: false, loading: true, error: null });
    const nav = within(renderHeader());

    expect(nav.getByRole('link', { name: 'Войти' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [student, 'Менің профилім'],
    [makeOrgUser(), 'Ұйым кабинеті'],
    [adminUser, 'Әкімші панелі'],
  ])('uses the Kazakh text in Kazakh (%#)', (user, name) => {
    useLanguageStore.setState({ language: 'kk' });
    useSessionStore.setState({ user });
    render(
      <MemoryRouter>
        <HeaderContainer />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name })).toBeInTheDocument();
  });
});
