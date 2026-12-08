import PDFDocument from 'pdfkit';
import { renderAwardCertificate } from './certificate-pdf.js';
import type { CertificateView } from './certificate-view.js';

const URL = 'https://eduportfolio.example/v/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde';

function view(overrides: Partial<CertificateView> = {}): CertificateView {
  return {
    title: 'EduPortfolio KZ · Подтверждение награды',
    studentLabel: 'Студент',
    // Every Kazakh letter beyond Russian: ә ғ қ ң ө ұ ү һ і.
    studentName: 'Әлібекова Ғалия Қоңырқызы Өмірұлы Үһі',
    awardTitle: 'Диплом · 1 место',
    fields: [
      { label: 'Событие', value: 'Областная олимпиада' },
      { label: 'Статус', value: 'исправлена' },
    ],
    verifyTitle: 'Проверить подлинность',
    verifyHint: 'Отсканируйте QR-код или откройте ссылку',
    verifyUrl: URL,
    disclaimer: 'Это подтверждение из реестра; оригинал выдан организацией.',
    ...overrides,
  };
}

describe('renderAwardCertificate', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns one A4 landscape PDF page', async () => {
    const pdf = await renderAwardCertificate(view());
    const raw = pdf.toString('latin1');

    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(raw).toContain('/MediaBox [0 0 841.89 595.28]');
    expect(raw).toMatch(/\/Type \/Pages\s*\/Count 1\b/);
    // The embedded font is DejaVu Sans, not a standard font without Cyrillic.
    expect(raw).toContain('DejaVuSans');
  });

  it('writes the full name, the texts and a clickable verification link', async () => {
    const text = vi.spyOn(PDFDocument.prototype, 'text');
    const pdf = await renderAwardCertificate(view());

    const written = text.mock.calls.map((call) => call[0]);
    expect(written).toContain('Әлібекова Ғалия Қоңырқызы Өмірұлы Үһі');
    expect(written).toContain('Диплом · 1 место');
    expect(written).toContain('исправлена');
    expect(written).toContain(URL);
    expect(written).toContain('Это подтверждение из реестра; оригинал выдан организацией.');
    expect(pdf.toString('latin1')).toContain(`/URI (${URL})`);
  });

  it('keeps a very long name on the one page', async () => {
    const pdf = await renderAwardCertificate(
      view({ studentName: 'Очень Длинное Имя '.repeat(20) }),
    );
    expect(pdf.toString('latin1')).toMatch(/\/Type \/Pages\s*\/Count 1\b/);
  });
});
