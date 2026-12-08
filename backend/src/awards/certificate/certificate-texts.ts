import type { CertificateLanguage } from '../award-certificate.contracts.js';

// Texts of the award confirmation PDF (BE-33). Same words as the web client (src/i18n/ru.ts, kk.ts).
// User data (names, event titles, free-text subjects, organization names) is never translated.

const ru = {
  title: 'EduPortfolio KZ · Подтверждение награды',
  student: 'Студент',
  award: 'Награда',
  event: 'Событие',
  subject: 'Предмет',
  level: 'Уровень',
  date: 'Дата события',
  organization: 'Организация',
  documentNumber: 'Номер документа',
  status: 'Статус',
  issuedAt: 'Дата выдачи PDF',
  verify: 'Проверить подлинность',
  verifyHint: 'Отсканируйте QR-код или откройте ссылку',
  disclaimer: 'Это подтверждение из реестра; оригинал выдан организацией.',
  type: {
    diploma: 'Диплом',
    certificate: 'Сертификат',
  },
  place: (place: number): string => `${place} место`,
  subjects: {
    mathematics: 'Математика',
    physics: 'Физика',
    chemistry: 'Химия',
  } as Record<string, string>,
  levels: {
    school: 'Школьный',
    district: 'Районный',
    regional: 'Областной',
    national: 'Республиканский',
    international: 'Международный',
  },
  statuses: {
    active: 'действительна',
    corrected: 'исправлена',
  },
};

export type CertificateTexts = typeof ru;

const kk: CertificateTexts = {
  title: 'EduPortfolio KZ · Марапатты растау',
  student: 'Студент',
  award: 'Марапат',
  event: 'Іс-шара',
  subject: 'Пән',
  level: 'Деңгей',
  date: 'Іс-шара күні',
  organization: 'Ұйым',
  documentNumber: 'Құжат нөмірі',
  status: 'Мәртебе',
  issuedAt: 'PDF берілген күн',
  verify: 'Түпнұсқалығын тексеру',
  verifyHint: 'QR-кодты сканерлеңіз немесе сілтемені ашыңыз',
  disclaimer: 'Бұл тізілімнен алынған растау; түпнұсқаны ұйым берген.',
  type: {
    diploma: 'Диплом',
    certificate: 'Сертификат',
  },
  place: (place: number): string => `${place} орын`,
  subjects: {
    mathematics: 'Математика',
    physics: 'Физика',
    chemistry: 'Химия',
  },
  levels: {
    school: 'Мектептік',
    district: 'Аудандық',
    regional: 'Облыстық',
    national: 'Республикалық',
    international: 'Халықаралық',
  },
  statuses: {
    active: 'жарамды',
    corrected: 'түзетілген',
  },
};

export function certificateTexts(lang: CertificateLanguage): CertificateTexts {
  return lang === 'kk' ? kk : ru;
}
