import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http';
import * as shareLinksApi from '../../api/shareLinks';
import { routes } from '../../router';
import { useSessionStore } from '../../stores/sessionStore';
import { makeVerification, makeVerificationAward } from '../../test/shareLinks';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

vi.mock('../../api/shareLinks', () => ({
  createShareLink: vi.fn(),
  listShareLinks: vi.fn(),
  revokeShareLink: vi.fn(),
  getVerification: vi.fn(),
}));

function renderVerify(token = 'tok-123'): HTMLElement {
  const router = createMemoryRouter(routes, { initialEntries: [`/v/${token}`] });
  return render(<RouterProvider router={router} />).container;
}

describe('VerifyPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // A verifier has no account.
    useSessionStore.setState({ user: null, checked: true, loading: false, error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows loading while the link is checked', () => {
    vi.mocked(shareLinksApi.getVerification).mockReturnValue(new Promise(() => undefined));
    renderVerify();

    expect(screen.getByRole('heading', { level: 1, name: 'Проверка диплома' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
  });

  it('shows the student, the term and every field of an award without a session', async () => {
    vi.mocked(shareLinksApi.getVerification).mockResolvedValue(makeVerification());
    const container = renderVerify('tok-123');

    const list = await screen.findByRole('list', { name: 'Награды' });
    expect(shareLinksApi.getVerification).toHaveBeenCalledWith('tok-123');
    expect(screen.getByText('Иванов Иван Иванович')).toBeInTheDocument();
    expect(screen.getByText('Ссылка действует до 01.05.2025')).toBeInTheDocument();

    const card = within(list).getByRole('article', { name: 'Диплом · 1 место' });
    expect(card).toHaveTextContent('Школа № 1');
    expect(card).toHaveTextContent('Городская олимпиада');
    expect(card).toHaveTextContent('Математика');
    expect(card).toHaveTextContent('15.03.2025');
    expect(card).toHaveTextContent('Областной');
    expect(card).toHaveTextContent('DOC-2025-001');
    expect(card).toHaveTextContent('Действительна');
    expect(card).not.toHaveTextContent('Отозвана');
    // Neither the token nor any id ends up on the screen; only the print-only signature holds the page address.
    const signature = screen.getByText('Проверено в EduPortfolio KZ').closest('footer');
    expect(signature).not.toBeNull();
    expect(signature).toHaveClass('hidden', 'print:block');
    const screenOnly = container.cloneNode(true) as HTMLElement;
    screenOnly.querySelector('main footer')?.remove();
    expect(screenOnly.innerHTML).not.toContain('tok-123');
  });

  it('shows "Печать" after a successful check and prints once on click', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    vi.mocked(shareLinksApi.getVerification).mockResolvedValue(makeVerification());
    renderVerify();

    const button = await screen.findByRole('button', { name: 'Печать' });
    expect(button).toHaveClass('print:hidden');
    fireEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('signs the printed sheet with the page address and the print date', async () => {
    vi.mocked(shareLinksApi.getVerification).mockResolvedValue(makeVerification());
    renderVerify();

    const signature = (await screen.findByText('Проверено в EduPortfolio KZ')).closest('footer');
    expect(signature).toHaveTextContent(window.location.href);
    expect(signature).toHaveTextContent(/Дата печати: \d{2}\.\d{2}\.\d{4}/);
    // The date is taken again right before printing (Ctrl+P skips the button).
    act(() => {
      window.dispatchEvent(new Event('beforeprint'));
    });
    expect(signature).toHaveTextContent(/Дата печати: \d{2}\.\d{2}\.\d{4}/);
  });

  it('has no "Печать" button while loading', () => {
    vi.mocked(shareLinksApi.getVerification).mockReturnValue(new Promise(() => undefined));
    renderVerify();

    expect(screen.queryByRole('button', { name: 'Печать' })).not.toBeInTheDocument();
  });

  it.each([
    [404, 'NOT_FOUND'],
    [410, 'SHARE_LINK_GONE'],
  ])('has no "Печать" button after %i %s', async (status, code) => {
    vi.mocked(shareLinksApi.getVerification).mockRejectedValue(new ApiError(status, code, 'server text'));
    renderVerify();

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Печать' })).not.toBeInTheDocument();
    expect(screen.queryByText('Проверено в EduPortfolio KZ')).not.toBeInTheDocument();
  });

  it('marks a revoked award with a red "Отозвана" mark', async () => {
    vi.mocked(shareLinksApi.getVerification).mockResolvedValue(
      makeVerification({
        awards: [
          makeVerificationAward(),
          makeVerificationAward({ status: 'revoked', type: 'certificate', place: null, documentNumber: 'DOC-2' }),
        ],
      }),
    );
    renderVerify();

    const revoked = await screen.findByRole('article', { name: 'Сертификат' });
    const mark = within(revoked).getByText('Отозвана');
    expect(mark).toHaveClass('bg-red-600');
    // Black-and-white print: the status stays as text in a frame, without the colored background.
    expect(mark).toHaveClass('print:bg-transparent', 'print:text-ink', 'print:border');
    expect(revoked).toHaveClass('break-inside-avoid');
    expect(revoked).toHaveTextContent('отозвана организацией');
    expect(screen.getByRole('article', { name: 'Диплом · 1 место' })).toHaveTextContent('Действительна');
  });

  it('says so when the link has no awards', async () => {
    vi.mocked(shareLinksApi.getVerification).mockResolvedValue(makeVerification({ awards: [] }));
    renderVerify();

    expect(await screen.findByText('В ссылке нет наград')).toBeInTheDocument();
  });

  it.each([
    [404, 'NOT_FOUND', 'Ссылка не найдена'],
    [422, 'VALIDATION_ERROR', 'Ссылка не найдена'],
    [410, 'SHARE_LINK_GONE', 'Ссылка больше не действует'],
    [429, 'TOO_MANY_REQUESTS', 'Слишком много запросов, попробуйте позже'],
    [0, 'NETWORK_ERROR', 'Нет связи с сервером'],
  ])('shows a text for %i %s', async (status, code, text) => {
    vi.mocked(shareLinksApi.getVerification).mockRejectedValue(new ApiError(status, code, 'server text'));
    renderVerify();

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Награды' })).not.toBeInTheDocument();
  });

  it('shows a generic text for an error that is not an ApiError', async () => {
    vi.mocked(shareLinksApi.getVerification).mockRejectedValue(new Error('boom'));
    renderVerify();

    expect(await screen.findByRole('alert')).toHaveTextContent('Что-то пошло не так');
  });
});
