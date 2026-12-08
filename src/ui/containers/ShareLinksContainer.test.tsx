import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toDataURL } from 'qrcode';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as awardsApi from '../../api/awards';
import { ApiError } from '../../api/http';
import * as shareLinksApi from '../../api/shareLinks';
import { routes } from '../../router';
import { useAwardsStore } from '../../stores/awardsStore';
import { useSessionStore } from '../../stores/sessionStore';
import { useShareLinksStore } from '../../stores/shareLinksStore';
import { makeAward } from '../../test/awards';
import { makeShareLink } from '../../test/shareLinks';

vi.mock('../../api/auth', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  registerStudent: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
}));

vi.mock('../../api/awards', () => ({
  getMyAwards: vi.fn(),
}));

vi.mock('../../api/shareLinks', () => ({
  createShareLink: vi.fn(),
  listShareLinks: vi.fn(),
  revokeShareLink: vi.fn(),
  getVerification: vi.fn(),
}));

vi.mock('qrcode', () => ({
  toDataURL: vi.fn(),
}));

const QR = 'data:image/png;base64,QR';
const URL_ = 'http://localhost:5173/v/secret-token';
const created = { id: 'l9', url: URL_, expiresAt: '2025-05-01T10:00:00.000Z' };

const activeAward = makeAward({ id: 'a1' });
const revokedAward = makeAward({
  id: 'a2',
  status: 'revoked',
  type: 'certificate',
  place: null,
  event: { title: 'Конкурс', subject: 'physics', date: '2025-02-01', level: 'school' },
});

function renderProfile(): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: ['/me'] });
  render(<RouterProvider router={router} />);
  return router;
}

/** Every key and value of a storage, to search for a secret in it. */
function storageText(storage: Storage): string {
  const parts: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i) ?? '';
    parts.push(key, storage.getItem(key) ?? '');
  }
  return parts.join('\n');
}

async function findForm(): Promise<HTMLElement> {
  return screen.findByRole('form', { name: 'Создать ссылку' });
}

function activeCheckbox(): HTMLElement {
  return screen.getByRole('checkbox', { name: /Диплом · 1 место — Городская олимпиада, 15\.03\.2025/ });
}

describe('ShareLinksContainer on /me', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAwardsStore.setState({ awards: null, loading: false, error: null });
    useShareLinksStore.setState({ links: null, loading: false, error: null });
    useSessionStore.setState({
      user: { userId: 'u1', role: 'student', locale: 'ru', studentId: 's1', organization: null, fullName: null },
      checked: true,
      loading: false,
      error: null,
    });
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [activeAward, revokedAward] });
    vi.mocked(shareLinksApi.listShareLinks).mockResolvedValue({ links: [] });
    vi.mocked(toDataURL).mockImplementation(() => Promise.resolve(QR));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is not shown and loads no links when there are no awards', async () => {
    vi.mocked(awardsApi.getMyAwards).mockResolvedValue({ awards: [] });
    renderProfile();

    expect(await screen.findByText('Пока наград нет')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Поделиться наградами' })).not.toBeInTheDocument();
    expect(shareLinksApi.listShareLinks).not.toHaveBeenCalled();
  });

  it('is not shown for a 403 on the awards', async () => {
    vi.mocked(awardsApi.getMyAwards).mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    renderProfile();

    expect(await screen.findByText('Это страница студента')).toBeInTheDocument();
    expect(shareLinksApi.listShareLinks).not.toHaveBeenCalled();
  });

  it('offers own awards; a revoked one cannot be chosen; the term is 30 by default', async () => {
    renderProfile();
    await findForm();

    expect(activeCheckbox()).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: /Сертификат — Конкурс.*отозвана, поделиться нельзя/ })).toBeDisabled();
    expect(screen.getByLabelText('Срок действия, дней')).toHaveValue('30');
  });

  it('creates a link and shows the url once, with a copy button and a QR code', async () => {
    vi.mocked(shareLinksApi.createShareLink).mockResolvedValue(created);
    renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.change(screen.getByLabelText('Срок действия, дней'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    const result = await screen.findByRole('region', { name: 'Ссылка создана' });
    expect(shareLinksApi.createShareLink).toHaveBeenCalledWith({ awardIds: ['a1'], expiresInDays: 7 });
    expect(within(result).getByLabelText('Ссылка')).toHaveValue(URL_);
    expect(within(result).getByText(/Ссылка показывается один раз/)).toBeInTheDocument();
    expect(within(result).getByText('Действует до 01.05.2025')).toBeInTheDocument();
    expect(await within(result).findByRole('img', { name: 'QR-код ссылки' })).toHaveAttribute('src', QR);
    expect(toDataURL).toHaveBeenCalledWith(URL_, expect.any(Object));
    // The QR image can be saved as a PNG file with a fixed name (no token in it).
    const download = within(result).getByRole('link', { name: 'Скачать QR' });
    expect(download).toHaveAttribute('download', 'eduportfolio-qr.png');
    expect(download.getAttribute('href')).toMatch(/^data:image\/png/);
    // The list is loaded again after the link is made; the form is reset.
    await waitFor(() => expect(shareLinksApi.listShareLinks).toHaveBeenCalledTimes(2));
    expect(activeCheckbox()).not.toBeChecked();
    expect(screen.getByLabelText('Срок действия, дней')).toHaveValue('30');

    fireEvent.click(within(result).getByRole('button', { name: 'Готово' }));
    expect(screen.queryByRole('region', { name: 'Ссылка создана' })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(URL_)).not.toBeInTheDocument();
  });

  it('keeps the url out of storage and stores and never shows it again after leaving /me', async () => {
    vi.mocked(shareLinksApi.createShareLink).mockResolvedValue(created);
    vi.mocked(shareLinksApi.listShareLinks)
      .mockResolvedValueOnce({ links: [] })
      .mockResolvedValue({ links: [makeShareLink({ id: 'l9' })] });
    const router = renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    const result = await screen.findByRole('region', { name: 'Ссылка создана' });
    expect(within(result).getByLabelText('Ссылка')).toHaveValue(URL_);
    await waitFor(() => expect(shareLinksApi.listShareLinks).toHaveBeenCalledTimes(2));
    const kept = [
      storageText(localStorage),
      storageText(sessionStorage),
      JSON.stringify(useShareLinksStore.getState()),
      JSON.stringify(useAwardsStore.getState()),
      JSON.stringify(useSessionStore.getState()),
    ];
    for (const text of kept) expect(text).not.toContain('secret-token');

    // Leave without "Готово", then come back.
    await act(async () => {
      await router.navigate('/');
    });
    expect(screen.queryByRole('region', { name: 'Ссылка создана' })).not.toBeInTheDocument();
    await act(async () => {
      await router.navigate('/me');
    });

    const list = await screen.findByRole('list', { name: 'Мои ссылки' });
    expect(within(list).getByRole('article', { name: 'Ссылка от 01.04.2025' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Ссылка создана' })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(URL_)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('secret-token');
  });

  it('copies the url and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.mocked(shareLinksApi.createShareLink).mockResolvedValue(created);
    renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Скопировать' }));

    expect(await screen.findByText('Ссылка скопирована')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(URL_);
  });

  it('tells how to copy by hand when the clipboard fails', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    vi.mocked(shareLinksApi.createShareLink).mockResolvedValue(created);
    renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Скопировать' }));

    expect(await screen.findByText(/Не удалось скопировать/)).toBeInTheDocument();
  });

  it('keeps the link when the QR code cannot be built', async () => {
    vi.mocked(toDataURL).mockImplementation(() => Promise.reject(new Error('too long')));
    vi.mocked(shareLinksApi.createShareLink).mockResolvedValue(created);
    renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    expect(await screen.findByText(/Не удалось построить QR-код/)).toBeInTheDocument();
    expect(screen.getByLabelText('Ссылка')).toHaveValue(URL_);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Скачать QR' })).not.toBeInTheDocument();
  });

  it('shows no "Скачать QR" while the QR code is being built', async () => {
    vi.mocked(toDataURL).mockImplementation(() => new Promise(() => undefined));
    vi.mocked(shareLinksApi.createShareLink).mockResolvedValue(created);
    renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    await screen.findByRole('region', { name: 'Ссылка создана' });
    expect(screen.queryByRole('link', { name: 'Скачать QR' })).not.toBeInTheDocument();
  });

  it('asks to choose an award and sends nothing', async () => {
    renderProfile();
    await findForm();

    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    expect(await screen.findByText('Выберите хотя бы одну награду')).toBeInTheDocument();
    expect(activeCheckbox()).toHaveFocus();
    expect(shareLinksApi.createShareLink).not.toHaveBeenCalled();
  });

  it.each(['0', '366', '1.5', 'abc', ''])('refuses the term "%s"', async (value) => {
    renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.change(screen.getByLabelText('Срок действия, дней'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    expect(await screen.findByText('Укажите целое число от 1 до 365')).toBeInTheDocument();
    expect(screen.getByLabelText('Срок действия, дней')).toHaveFocus();
    expect(shareLinksApi.createShareLink).not.toHaveBeenCalled();
  });

  it('explains 422 AWARDS_NOT_SHAREABLE', async () => {
    vi.mocked(shareLinksApi.createShareLink).mockRejectedValue(
      new ApiError(422, 'AWARDS_NOT_SHAREABLE', 'server text'),
    );
    renderProfile();
    await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Одной из выбранных наград поделиться нельзя');
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Ссылка создана' })).not.toBeInTheDocument();
  });

  it('explains 403 GUARDIAN_CONSENT_REQUIRED in the form', async () => {
    vi.mocked(shareLinksApi.createShareLink).mockRejectedValue(
      new ApiError(403, 'GUARDIAN_CONSENT_REQUIRED', 'server text'),
    );
    renderProfile();
    const form = await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Чтобы делиться наградами, нужно согласие родителя или опекуна',
    );
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Ссылка создана' })).not.toBeInTheDocument();
    // The choice stays, so the student does not have to pick the awards again.
    expect(activeCheckbox()).toBeChecked();
  });

  it('sends one request when "Создать ссылку" is clicked twice', async () => {
    vi.mocked(shareLinksApi.createShareLink).mockReturnValue(new Promise(() => undefined));
    renderProfile();
    const form = await findForm();

    fireEvent.click(activeCheckbox());
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(await screen.findByRole('button', { name: 'Отправка…' })).toBeDisabled();
    expect(shareLinksApi.createShareLink).toHaveBeenCalledTimes(1);
  });

  it('shows loading and then an empty list', async () => {
    let resolve: (value: { links: [] }) => void = () => undefined;
    vi.mocked(shareLinksApi.listShareLinks).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    renderProfile();
    await findForm();

    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    resolve({ links: [] });
    expect(await screen.findByText('Ссылок пока нет')).toBeInTheDocument();
  });

  it('shows the status, term and number of awards; "Отозвать" only for an active link', async () => {
    vi.mocked(shareLinksApi.listShareLinks).mockResolvedValue({
      links: [
        makeShareLink({ id: 'l1', awardIds: ['a1', 'a3'] }),
        makeShareLink({ id: 'l2', status: 'expired', createdAt: '2025-01-10T10:00:00.000Z' }),
        makeShareLink({
          id: 'l3',
          status: 'revoked',
          createdAt: '2025-02-10T10:00:00.000Z',
          revokedAt: '2025-02-12T10:00:00.000Z',
        }),
      ],
    });
    renderProfile();

    const list = await screen.findByRole('list', { name: 'Мои ссылки' });
    const active = within(list).getByRole('article', { name: 'Ссылка от 01.04.2025' });
    expect(active).toHaveTextContent('Активна');
    expect(active).toHaveTextContent('Действует до 01.05.2025');
    expect(active).toHaveTextContent('Наград: 2');
    expect(within(active).getByRole('button', { name: 'Отозвать ссылку от 01.04.2025' })).toBeEnabled();

    const expired = within(list).getByRole('article', { name: 'Ссылка от 10.01.2025' });
    expect(expired).toHaveTextContent('Истекла');
    expect(within(expired).queryByRole('button')).not.toBeInTheDocument();

    const revoked = within(list).getByRole('article', { name: 'Ссылка от 10.02.2025' });
    expect(revoked).toHaveTextContent('Отозвана 12.02.2025');
    expect(within(revoked).queryByRole('button')).not.toBeInTheDocument();
  });

  it('revokes an active link once and reloads the list', async () => {
    vi.mocked(shareLinksApi.listShareLinks)
      .mockResolvedValueOnce({ links: [makeShareLink()] })
      .mockResolvedValueOnce({ links: [makeShareLink({ status: 'revoked', revokedAt: '2025-04-02T10:00:00.000Z' })] });
    vi.mocked(shareLinksApi.revokeShareLink).mockResolvedValue(undefined);
    renderProfile();

    const button = await screen.findByRole('button', { name: 'Отозвать ссылку от 01.04.2025' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(await screen.findByText('Ссылка отозвана')).toBeInTheDocument();
    expect(shareLinksApi.revokeShareLink).toHaveBeenCalledTimes(1);
    expect(shareLinksApi.revokeShareLink).toHaveBeenCalledWith('l1');
    expect(await screen.findByText(/Отозвана 02\.04\.2025/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Отозвать ссылку/ })).not.toBeInTheDocument();
  });

  it('shows a revoke error and reloads the list on 404', async () => {
    vi.mocked(shareLinksApi.listShareLinks)
      .mockResolvedValueOnce({ links: [makeShareLink()] })
      .mockResolvedValueOnce({ links: [] });
    vi.mocked(shareLinksApi.revokeShareLink).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'Not found'));
    renderProfile();

    fireEvent.click(await screen.findByRole('button', { name: 'Отозвать ссылку от 01.04.2025' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Запись не найдена');
    expect(await screen.findByText('Ссылок пока нет')).toBeInTheDocument();
  });

  it('shows a revoke error without reloading for other codes', async () => {
    vi.mocked(shareLinksApi.listShareLinks).mockResolvedValue({ links: [makeShareLink()] });
    vi.mocked(shareLinksApi.revokeShareLink).mockRejectedValue(new Error('boom'));
    renderProfile();

    fireEvent.click(await screen.findByRole('button', { name: 'Отозвать ссылку от 01.04.2025' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Что-то пошло не так');
    expect(shareLinksApi.listShareLinks).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Отозвать ссылку от 01.04.2025' })).toBeEnabled();
  });

  it('shows a list error with a retry button', async () => {
    vi.mocked(shareLinksApi.listShareLinks)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce({ links: [] });
    renderProfile();
    await findForm();

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Ссылок пока нет')).toBeInTheDocument();
  });
});
