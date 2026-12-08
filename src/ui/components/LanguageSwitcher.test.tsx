import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kk } from '../../i18n/kk';
import { routes } from '../../router';
import { useLanguageStore } from '../../stores/languageStore';
import { useSessionStore } from '../../stores/sessionStore';

// No network in tests: the API client is replaced with stubs.
vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

// The home page loads the announcements (BE-32); their block has its own tests.
vi.mock('../../api/announcements', () => ({
  getAnnouncements: () => Promise.resolve({ announcements: [] }),
}));

// The home page also lists verified organizations (FE-27); their block has its own tests.
vi.mock('../../api/organizations', () => ({
  getPublicOrganizations: () => Promise.resolve({ organizations: [] }),
}));

const STORAGE_KEY = 'eduportfolio.language';
const ruTitle = 'Все дипломы и сертификаты студента в одном месте';

function renderHome(appRoutes: typeof routes = routes): void {
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
  render(<RouterProvider router={router} />);
}

/** A page reload: fresh modules (so the store reads localStorage again) and a new render. */
async function reload(): Promise<void> {
  cleanup();
  vi.resetModules();
  const fresh = await import('../../router');
  renderHome(fresh.routes);
}

function switcher(name: string): HTMLElement {
  return within(screen.getByRole('banner')).getByRole('group', { name });
}

describe('language switcher', () => {
  beforeEach(() => {
    localStorage.clear();
    useLanguageStore.setState({ language: 'ru' });
    document.documentElement.lang = 'ru';
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows Russian by default with РУС pressed', () => {
    renderHome();

    const group = switcher('Язык интерфейса');
    expect(within(group).getByRole('button', { name: 'РУС' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: 'ҚАЗ' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ruTitle);
  });

  it('switches the page texts to Kazakh and back', () => {
    renderHome();

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(kk.home.title);
    expect(screen.getByRole('link', { name: kk.nav.login })).toHaveAttribute('href', '/login');
    expect(within(switcher(kk.nav.language)).getByRole('button', { name: 'ҚАЗ' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'РУС' }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ruTitle);
    expect(screen.getByRole('link', { name: 'Войти' })).toBeInTheDocument();
  });

  it('sets <html lang> to the chosen language', () => {
    renderHome();
    expect(document.documentElement.lang).toBe('ru');

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));
    expect(document.documentElement.lang).toBe('kk');

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'РУС' }));
    expect(document.documentElement.lang).toBe('ru');
  });

  it('keeps the choice after a reload', async () => {
    renderHome();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));
    expect(localStorage.getItem(STORAGE_KEY)).toBe('kk');
    // Forget the choice in memory: after the reload only localStorage can bring Kazakh back.
    useLanguageStore.setState({ language: 'ru' });

    await reload();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(kk.home.title);
    expect(document.documentElement.lang).toBe('kk');
  });

  it('works in Russian without crashing when localStorage is not available', async () => {
    localStorage.setItem(STORAGE_KEY, 'kk');
    // Kazakh in memory before the reload, so Russian afterwards can only come from the fallback.
    useLanguageStore.setState({ language: 'kk' });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    await reload();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ruTitle);
    expect(document.documentElement.lang).toBe('ru');

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ҚАЗ' }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(kk.home.title);
    expect(document.documentElement.lang).toBe('kk');
  });
});
