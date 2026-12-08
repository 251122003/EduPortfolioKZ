import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { subjectText, useT } from '../../i18n';
import type { StudentAward } from '../../types/api';
import { awardTitle, formatDate } from '../format';
import { Detail, StatusBadge } from './AwardParts';

interface AwardCardProps {
  award: StudentAward;
  /** Buttons under the details, e.g. "Download PDF". */
  actions?: ReactNode;
}

/** One award of the student. Revoked awards are muted and show the reason when there is one. */
export function AwardCard({ award, actions }: AwardCardProps): ReactElement {
  const t = useT();
  const revoked = award.status === 'revoked';
  const titleId = `award-${award.id}-title`;

  return (
    <article
      aria-labelledby={titleId}
      className={`rounded-xl p-5 shadow-sm ${revoked ? 'bg-ink/5 text-ink/60' : 'bg-white text-ink'}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <h2 id={titleId} className="text-lg font-semibold">
          {awardTitle(award)}
        </h2>
        <StatusBadge status={award.status} />
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <Detail label={t.awards.subject} value={subjectText(award.event.subject)} />
        <Detail label={t.awards.event} value={award.event.title} />
        <Detail label={t.awards.level} value={t.awards.levels[award.event.level]} />
        <Detail
          label={t.awards.organization}
          value={
            // FE-28: only a verified organization has a public page; others would answer 404.
            award.organization.status === 'verified' ? (
              <Link
                to={`/organizations/${encodeURIComponent(award.organization.id)}`}
                className="text-primary underline underline-offset-2 hover:text-primary-dark"
              >
                {award.organization.name}
              </Link>
            ) : (
              award.organization.name
            )
          }
        />
        <Detail label={t.awards.date} value={formatDate(award.event.date)} />
        <Detail label={t.awards.documentNumber} value={award.documentNumber} mono />
        {revoked && award.revokeReason !== null && (
          <div className="sm:col-span-2">
            <Detail label={t.awards.revokeReason} value={award.revokeReason} />
          </div>
        )}
      </dl>
      {actions !== undefined && <div className="mt-4">{actions}</div>}
    </article>
  );
}
