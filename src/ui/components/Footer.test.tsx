import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kk } from '../../i18n/kk';
import { ru } from '../../i18n/ru';
import { routes } from '../../router';
import { useLanguageStore } from '../../stores/languageStore';
import { useSessionStore } from '../../stores/sessionStore';

// No network in tests: the API clients the pages use are replaced with stubs.
vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

vi.mock('../../api/announcements', () => ({
  getAnnouncements: () => Promise.resolve({ announcements: [] }),
}));

// The home page also lists verified organizations (FE-27); their block has its own tests.
vi.mock('../../api/organizations', () => ({
  getPublicOrganizations: () => Promise.resolve({ organizations: [] }),
}));

function renderAt(path: string): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

const footer = (): HTMLElement => screen.getByRole('contentinfo');

describe('Footer (FE-26)', () => {
  beforeEach(() => {
    localStorage.clear();
    useLanguageStore.setState({ language: 'ru' });
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  it.each(['/', '/register', '/login', '/privacy', '/no-such-page'])('is shown on %s', (path) => {
    renderAt(path);

    const content = within(footer());
    expect(content.getByText(ru.footer.about)).toBeInTheDocument();
    expect(content.getByText('Учебный проект. Данные синтетические.')).toBeInTheDocument();
    expect(content.getByText(/© 2026/)).toBeInTheDocument();
    expect(content.getByRole('link', { name: 'Конфиденциальность' })).toHaveAttribute('href', '/privacy');
    expect(content.getByRole('group', { name: 'Язык интерфейса' })).toBeInTheDocument();
  });

  it('opens /privacy from the footer link', async () => {
    const router = renderAt('/');
    fireEvent.click(within(footer()).getByRole('link', { name: 'Конфиденциальность' }));

    expect(await screen.findByRole('heading', { level: 1, name: ru.pages.privacy })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/privacy');
  });

  it('switches the whole page to Kazakh and back, in step with the header switch', () => {
    renderAt('/');
    const header = (): ReturnType<typeof within> => within(screen.getByRole('banner'));

    fireEvent.click(within(footer()).getByRole('button', { name: 'ҚАЗ' }));

    expect(useLanguageStore.getState().language).toBe('kk');
    expect(document.documentElement.lang).toBe('kk');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(kk.home.title);
    expect(within(footer()).getByText(kk.footer.educational)).toBeInTheDocument();
    expect(within(footer()).getByRole('link', { name: kk.footer.privacy })).toHaveAttribute('href', '/privacy');
    expect(within(footer()).getByRole('button', { name: 'ҚАЗ' })).toHaveAttribute('aria-pressed', 'true');
    expect(header().getByRole('button', { name: 'ҚАЗ' })).toHaveAttribute('aria-pressed', 'true');
    expect(header().getByRole('link', { name: kk.nav.login })).toBeInTheDocument();

    fireEvent.click(within(footer()).getByRole('button', { name: 'РУС' }));

    expect(document.documentElement.lang).toBe('ru');
    expect(within(footer()).getByText(ru.footer.educational)).toBeInTheDocument();
    expect(header().getByRole('button', { name: 'РУС' })).toHaveAttribute('aria-pressed', 'true');
  });
});
