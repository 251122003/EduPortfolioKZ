import type { CertificateLanguage } from '../award-certificate.contracts.js';
import type { CertificateAwardRow } from '../student-awards.repository.js';
import { certificateTexts } from './certificate-texts.js';

/** One labelled line of the PDF. */
export interface CertificateField {
  label: string;
  value: string;
}

/** Everything the PDF prints, already as text. No IIN, phone or ids. */
export interface CertificateView {
  title: string;
  studentLabel: string;
  studentName: string;
  awardTitle: string;
  fields: CertificateField[];
  verifyTitle: string;
  verifyHint: string;
  verifyUrl: string;
  disclaimer: string;
}

/** DD.MM.YYYY of the day in the given time zone. */
function formatDay(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}.${part('month')}.${part('year')}`;
}

/** The PDF is issued in Kazakhstan: the issue day is counted there, not in UTC. */
const ISSUE_TIME_ZONE = 'Asia/Almaty';

/** Builds the PDF text from an active or corrected award. A revoked award never gets here. */
export function toCertificateView(
  award: CertificateAwardRow & { status: 'active' | 'corrected' },
  verifyUrl: string,
  issuedAt: Date,
  lang: CertificateLanguage,
): CertificateView {
  const t = certificateTexts(lang);
  const type = t.type[award.type];
  const subject = t.subjects[award.event.subject] ?? award.event.subject;
  return {
    title: t.title,
    studentLabel: t.student,
    studentName: award.student.fullName,
    awardTitle: award.place === null ? type : `${type} · ${t.place(award.place)}`,
    fields: [
      { label: t.event, value: award.event.title },
      { label: t.subject, value: subject },
      { label: t.level, value: t.levels[award.event.level] },
      // eventDate is a DATE column: Prisma gives midnight UTC, so the UTC day is the event day.
      { label: t.date, value: formatDay(award.event.eventDate, 'UTC') },
      { label: t.organization, value: award.event.organization.name },
      { label: t.documentNumber, value: award.documentNumber },
      { label: t.status, value: t.statuses[award.status] },
      { label: t.issuedAt, value: formatDay(issuedAt, ISSUE_TIME_ZONE) },
    ],
    verifyTitle: t.verify,
    verifyHint: t.verifyHint,
    verifyUrl,
    disclaimer: t.disclaimer,
  };
}
