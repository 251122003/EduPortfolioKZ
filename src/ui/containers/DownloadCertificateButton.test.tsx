import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as awardsApi from '../../api/awards';
import { ApiError, type DownloadedFile } from '../../api/http';
import { useLanguageStore } from '../../stores/languageStore';
import { useShareLinksStore } from '../../stores/shareLinksStore';
import { DownloadCertificateButton } from './DownloadCertificateButton';

vi.mock('../../api/awards', () => ({
  getMyAwards: vi.fn(),
  downloadAwardCertificate: vi.fn(),
}));

const PDF: DownloadedFile = {
  blob: new Blob(['%PDF-1.3'], { type: 'application/pdf' }),
  fileName: 'EduPortfolio-DOC-1.pdf',
};

describe('DownloadCertificateButton', () => {
  const createObjectURL = vi.fn(() => 'blob:pdf-1');
  const revokeObjectURL = vi.fn();
  const load = vi.fn(() => Promise.resolve());
  let click: ReturnType<typeof vi.spyOn>;
  let downloadName: string | null;

  beforeEach(() => {
    vi.resetAllMocks();
    createObjectURL.mockReturnValue('blob:pdf-1');
    load.mockResolvedValue(undefined);
    // jsdom has no object URLs and does not download files; removed again in afterEach.
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectURL,
      configurable: true,
    });
    downloadName = null;
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadName = this.download;
    });
    useShareLinksStore.setState({ load });
    useLanguageStore.getState().setLanguage('ru');
  });

  afterEach(() => {
    click.mockRestore();
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('shows the loading state and ignores a second click while the PDF is made', async () => {
    let resolve: (file: DownloadedFile) => void = () => undefined;
    vi.mocked(awardsApi.downloadAwardCertificate).mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    render(<DownloadCertificateButton awardId="award-1" />);

    const button = screen.getByRole('button', { name: 'Скачать PDF' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(screen.getByRole('button', { name: 'Готовим PDF…' })).toBeDisabled();
    expect(awardsApi.downloadAwardCertificate).toHaveBeenCalledTimes(1);
    expect(awardsApi.downloadAwardCertificate).toHaveBeenCalledWith('award-1', 'ru');

    await act(async () => {
      resolve(PDF);
    });
    expect(screen.getByRole('button', { name: 'Скачать PDF' })).toBeEnabled();
  });

  it('saves the file under the server name and reloads "My links"', async () => {
    vi.mocked(awardsApi.downloadAwardCertificate).mockResolvedValue(PDF);
    render(<DownloadCertificateButton awardId="award-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Скачать PDF' }));

    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(createObjectURL).toHaveBeenCalledWith(PDF.blob);
    expect(downloadName).toBe('EduPortfolio-DOC-1.pdf');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:pdf-1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('uses a fallback name and the current language', async () => {
    useLanguageStore.getState().setLanguage('kk');
    vi.mocked(awardsApi.downloadAwardCertificate).mockResolvedValue({
      ...PDF,
      fileName: null,
    });
    render(<DownloadCertificateButton awardId="award-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'PDF жүктеу' }));

    await waitFor(() => expect(downloadName).toBe('EduPortfolio-award.pdf'));
    expect(awardsApi.downloadAwardCertificate).toHaveBeenCalledWith('award-1', 'kk');
  });

  it.each([
    [403, 'GUARDIAN_CONSENT_REQUIRED', 'Чтобы скачать PDF с QR-кодом, нужно согласие родителя или опекуна'],
    [404, 'NOT_FOUND', 'Награда не найдена. Обновите страницу'],
    [409, 'AWARD_REVOKED', 'Награда отозвана, PDF недоступен. Обновите страницу'],
    [429, 'TOO_MANY_REQUESTS', 'Слишком много запросов. Подождите немного и попробуйте снова'],
  ])('shows the text for %i %s and saves nothing', async (status, code, text) => {
    vi.mocked(awardsApi.downloadAwardCertificate).mockRejectedValue(new ApiError(status, code, 'server text'));
    render(<DownloadCertificateButton awardId="award-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Скачать PDF' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Скачать PDF' })).toBeEnabled();
  });
});
