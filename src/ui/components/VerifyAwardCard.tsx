import type { ReactElement } from 'react';
import { subjectText, useT } from '../../i18n';
import type { VerificationAward } from '../../types/api';
import { awardTitle, formatDate } from '../format';
import { Detail } from './AwardParts';

const statusClass: Record<VerificationAward['status'], string> = {
  active: 'bg-green-100 text-green-800',
  corrected: 'bg-yellow-100 text-yellow-900',
  revoked: 'bg-red-600 text-white',
};

interface VerifyAwardCardProps {
  award: VerificationAward;
  /** Unique within the page; the award has no id on purpose (FR-17). */
  titleId: string;
}

/** One award on the public verification page. A revoked award gets a red mark (UC-3 A3). */
export function VerifyAwardCard({ award, titleId }: VerifyAwardCardProps): ReactElement {
  const t = useT();
  const revoked = award.status === 'revoked';

  return (
    <article
      aria-labelledby={titleId}
      className={`break-inside-avoid rounded-xl p-5 shadow-sm print:shadow-none ${revoked ? 'border-2 border-red-600 bg-red-50' : 'bg-white print:border print:border-ink/40'}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <h2 id={titleId} className="text-lg font-semibold">
          {awardTitle(award)}
        </h2>
        {/* On paper the colors may be gone: the mark becomes black text in a frame. */}
        <p
          className={`rounded-full px-3 py-1 text-sm font-semibold ${statusClass[award.status]} print:border print:border-current print:bg-transparent print:text-ink`}
        >
          <span className="sr-only">{t.awards.statusLabel}: </span>
          {t.verify.status[award.status]}
        </p>
      </div>
      {revoked && <p className="mb-4 font-medium text-red-800">{t.verify.revokedNote}</p>}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <Detail label={t.awards.organization} value={award.organization.name} />
        <Detail label={t.awards.event} value={award.event.title} />
        <Detail label={t.awards.subject} value={subjectText(award.event.subject)} />
        <Detail label={t.awards.date} value={formatDate(award.event.date)} />
        <Detail label={t.awards.level} value={t.awards.levels[award.event.level]} />
        <Detail label={t.awards.documentNumber} value={award.documentNumber} mono />
      </dl>
    </article>
  );
}
