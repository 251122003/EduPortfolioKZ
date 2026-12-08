import type { CertificateAwardRow } from '../student-awards.repository.js';
import { toCertificateView } from './certificate-view.js';

function award(
  overrides: Partial<CertificateAwardRow> = {},
): CertificateAwardRow & { status: 'active' | 'corrected' } {
  return {
    type: 'diploma',
    place: 1,
    documentNumber: 'DOC-2026-001',
    event: {
      title: 'Областная олимпиада',
      subject: 'mathematics',
      eventDate: new Date('2026-03-15T00:00:00.000Z'),
      level: 'regional',
      organization: { name: 'Школа № 1' },
    },
    student: { fullName: 'Әлібекова Гүлнұр Қайратқызы' },
    ...overrides,
    status: 'active',
  };
}

const URL = 'https://eduportfolio.example/v/token';
// 20:30 UTC on 7 December is already 8 December in Almaty (UTC+5).
const ISSUED = new Date('2026-12-07T20:30:00.000Z');

function value(view: ReturnType<typeof toCertificateView>, label: string): string | undefined {
  return view.fields.find((field) => field.label === label)?.value;
}

describe('toCertificateView', () => {
  it('builds the Russian text with the full name and all details', () => {
    const view = toCertificateView(award(), URL, ISSUED, 'ru');

    expect(view.title).toBe('EduPortfolio KZ · Подтверждение награды');
    expect(view.studentName).toBe('Әлібекова Гүлнұр Қайратқызы');
    expect(view.awardTitle).toBe('Диплом · 1 место');
    expect(view.fields).toEqual([
      { label: 'Событие', value: 'Областная олимпиада' },
      { label: 'Предмет', value: 'Математика' },
      { label: 'Уровень', value: 'Областной' },
      { label: 'Дата события', value: '15.03.2026' },
      { label: 'Организация', value: 'Школа № 1' },
      { label: 'Номер документа', value: 'DOC-2026-001' },
      { label: 'Статус', value: 'действительна' },
      { label: 'Дата выдачи PDF', value: '08.12.2026' },
    ]);
    expect(view.verifyUrl).toBe(URL);
    expect(view.disclaimer).toBe('Это подтверждение из реестра; оригинал выдан организацией.');
  });

  it('marks a corrected award as corrected', () => {
    const view = toCertificateView({ ...award(), status: 'corrected' }, URL, ISSUED, 'ru');
    expect(value(view, 'Статус')).toBe('исправлена');
  });

  it('builds the Kazakh text', () => {
    const view = toCertificateView({ ...award(), status: 'corrected' }, URL, ISSUED, 'kk');

    expect(view.title).toBe('EduPortfolio KZ · Марапатты растау');
    expect(view.awardTitle).toBe('Диплом · 1 орын');
    expect(value(view, 'Деңгей')).toBe('Облыстық');
    expect(value(view, 'Мәртебе')).toBe('түзетілген');
  });

  it('shows only the type without a place and an unknown subject as it is', () => {
    const base = award();
    const view = toCertificateView(
      { ...base, type: 'certificate', place: null, event: { ...base.event, subject: 'robotics' } },
      URL,
      ISSUED,
      'ru',
    );

    expect(view.awardTitle).toBe('Сертификат');
    expect(value(view, 'Предмет')).toBe('robotics');
  });

  it('copies only the listed fields', () => {
    const leaky = { ...award(), studentId: 'student-1', iinEncrypted: 'x', phone: '+77001234567' };
    const json = JSON.stringify(toCertificateView(leaky, URL, ISSUED, 'ru'));
    expect(json).not.toMatch(/student-1|iin|phone|\+7700/i);
  });
});
