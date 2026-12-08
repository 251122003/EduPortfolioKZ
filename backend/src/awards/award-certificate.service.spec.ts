import { HttpException } from '@nestjs/common';
import type { ShareLinksService } from '../share-links/share-links.service.js';
import { guardianConsentRequired } from '../share-links/share-links.errors.js';
import {
  AwardCertificateService,
  CERTIFICATE_LINK_DAYS,
  certificateFileName,
} from './award-certificate.service.js';
import type { CertificateAwardRow, StudentAwardsRepository } from './student-awards.repository.js';

// The renderer is replaced by a mock created in vi.hoisted, so the test holds the mock itself and
// does not read it back through an import. Reading it back failed on Windows when the shell's cwd
// had a lowercase drive letter (c:/ vs C:/): the import and the mock got different module ids,
// and the spec saw the real renderer.
const { renderMock } = vi.hoisted(() => ({ renderMock: vi.fn() }));

vi.mock(import('./certificate/certificate-pdf.js'), () => ({
  renderAwardCertificate: renderMock,
}));

const IIN = '070101234567';
const URL = 'https://eduportfolio.example/v/secret-token';
const NOW = new Date('2026-12-08T06:00:00.000Z');

function award(overrides: Partial<CertificateAwardRow> = {}): CertificateAwardRow {
  return {
    type: 'diploma',
    place: 2,
    documentNumber: 'DOC 2026/7',
    status: 'active',
    event: {
      title: 'Олимпиада',
      subject: 'physics',
      eventDate: new Date('2026-04-20T00:00:00.000Z'),
      level: 'national',
      organization: { name: 'Центр' },
    },
    student: { fullName: 'Тестов Тест' },
    ...overrides,
  };
}

async function errorOf(promise: Promise<unknown>): Promise<{ status: number; code: unknown }> {
  const error: unknown = await promise.catch((e: unknown) => e);
  if (!(error instanceof HttpException)) {
    throw new Error('expected an HttpException');
  }
  const body = error.getResponse() as { code?: unknown };
  return { status: error.getStatus(), code: body.code };
}

describe('AwardCertificateService', () => {
  const repository = {
    findStudentIdByUserId: vi.fn(),
    findCertificateAward: vi.fn(),
  };
  const shareLinks = { create: vi.fn() };
  const service = new AwardCertificateService(
    repository as unknown as StudentAwardsRepository,
    shareLinks as unknown as ShareLinksService,
    () => NOW,
  );
  const render = renderMock;

  beforeEach(() => {
    vi.clearAllMocks();
    repository.findStudentIdByUserId.mockResolvedValue('student-1');
    repository.findCertificateAward.mockResolvedValue(award());
    shareLinks.create.mockResolvedValue({ id: 'link-1', url: URL, expiresAt: '2027-12-08' });
    render.mockResolvedValue(Buffer.from('%PDF-1.3'));
  });

  it('creates a 365-day link to this one award and renders the PDF with it', async () => {
    const result = await service.build('user-1', 'award-1', 'ru');

    expect(repository.findCertificateAward).toHaveBeenCalledWith('student-1', 'award-1');
    expect(shareLinks.create).toHaveBeenCalledWith('user-1', {
      awardIds: ['award-1'],
      expiresInDays: CERTIFICATE_LINK_DAYS,
    });
    expect(CERTIFICATE_LINK_DAYS).toBe(365);
    const view = render.mock.calls[0][0];
    expect(view.studentName).toBe('Тестов Тест');
    expect(view.verifyUrl).toBe(URL);
    expect(view.fields).toContainEqual({ label: 'Дата выдачи PDF', value: '08.12.2026' });
    expect(result.pdf.toString()).toMatch(/^%PDF/);
    expect(result.fileName).toBe('EduPortfolio-DOC-2026-7.pdf');
  });

  it('renders a corrected award as corrected, in Kazakh when asked', async () => {
    repository.findCertificateAward.mockResolvedValue(award({ status: 'corrected' }));
    await service.build('user-1', 'award-1', 'kk');

    expect(render.mock.calls[0][0].fields).toContainEqual({
      label: 'Мәртебе',
      value: 'түзетілген',
    });
  });

  it('answers 409 AWARD_REVOKED for a revoked award and creates no link', async () => {
    repository.findCertificateAward.mockResolvedValue(award({ status: 'revoked' }));

    await expect(errorOf(service.build('user-1', 'award-1', 'ru'))).resolves.toEqual({
      status: 409,
      code: 'AWARD_REVOKED',
    });
    expect(shareLinks.create).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it('answers 404 NOT_FOUND for an unknown or foreign award', async () => {
    repository.findCertificateAward.mockResolvedValue(null);

    await expect(errorOf(service.build('user-1', 'award-x', 'ru'))).resolves.toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(shareLinks.create).not.toHaveBeenCalled();
  });

  it('passes on 403 GUARDIAN_CONSENT_REQUIRED from the link and renders nothing', async () => {
    shareLinks.create.mockRejectedValue(guardianConsentRequired());

    await expect(errorOf(service.build('user-1', 'award-1', 'ru'))).resolves.toEqual({
      status: 403,
      code: 'GUARDIAN_CONSENT_REQUIRED',
    });
    expect(render).not.toHaveBeenCalled();
  });

  it('answers 401 when the user has no student record', async () => {
    repository.findStudentIdByUserId.mockResolvedValue(null);

    await expect(errorOf(service.build('ghost', 'award-1', 'ru'))).resolves.toEqual({
      status: 401,
      code: 'UNAUTHORIZED',
    });
    expect(repository.findCertificateAward).not.toHaveBeenCalled();
  });
});

describe('certificateFileName', () => {
  it.each([
    ['DOC-2026-001', 'EduPortfolio-DOC-2026-001.pdf'],
    ['№ 15/2026', 'EduPortfolio-15-2026.pdf'],
    ['"; rm -rf', 'EduPortfolio-rm--rf.pdf'],
    ['Диплом', 'EduPortfolio-award.pdf'],
  ])('makes a safe name from %s', (documentNumber, expected) => {
    expect(certificateFileName(documentNumber)).toBe(expected);
  });

  it('never contains anything but the document number', () => {
    expect(certificateFileName('X1')).not.toContain(IIN);
  });
});
