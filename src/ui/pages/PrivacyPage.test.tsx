import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kk } from '../../i18n/kk';
import { ru } from '../../i18n/ru';
import { routes } from '../../router';
import { useLanguageStore } from '../../stores/languageStore';
import { useSessionStore } from '../../stores/sessionStore';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

function renderPrivacy(): void {
  const router = createMemoryRouter(routes, { initialEntries: ['/privacy'] });
  render(<RouterProvider router={router} />);
}

describe('PrivacyPage (FE-26)', () => {
  beforeEach(() => {
    localStorage.clear();
    useLanguageStore.setState({ language: 'ru' });
    // A guest: the page is public.
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it('is public and shows every section in Russian', () => {
    renderPrivacy();

    expect(screen.getByRole('heading', { level: 1, name: 'Как мы используем данные' })).toBeInTheDocument();
    for (const section of ru.privacy.sections) {
      const region = screen.getByRole('region', { name: section.title });
      expect(within(region).getAllByRole('listitem')).toHaveLength(section.items.length);
    }
    expect(screen.getByRole('heading', { level: 2, name: 'Что видно по публичной ссылке' })).toBeInTheDocument();
    expect(screen.getByText('ИИН и телефон по ссылке не видны.')).toBeInTheDocument();
  });

  it('switches to Kazakh', () => {
    renderPrivacy();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));

    expect(screen.getByRole('heading', { level: 1, name: kk.pages.privacy })).toBeInTheDocument();
    for (const section of kk.privacy.sections) {
      expect(screen.getByRole('heading', { level: 2, name: section.title })).toBeInTheDocument();
    }
  });

  it('has no sample IIN or phone number in the text', () => {
    renderPrivacy();
    const text = screen.getByRole('main').textContent ?? '';
    expect(text).not.toMatch(/\d{10,}/);
    expect(text).not.toMatch(/\+7\s?\d/);
  });
});
