import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import type { OrganizationAward } from '../../types/api';
import { awardTitle, formatDate, formatTimestampDate } from '../format';
import { Detail, StatusBadge } from './AwardParts';

interface OrgAwardCardProps {
  award: OrganizationAward;
}

/** One award issued by the organization. Revoked awards are muted. */
export function OrgAwardCard({ award }: OrgAwardCardProps): ReactElement {
  const t = useT();
  const revoked = award.status === 'revoked';
  const titleId = `org-award-${award.id}-title`;

  return (
    <article
      aria-labelledby={titleId}
      className={`h-full rounded-xl p-5 shadow-sm ${revoked ? 'bg-ink/5 text-ink/60' : 'bg-white text-ink'}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <h3 id={titleId} className="text-lg font-semibold">
          {awardTitle(award)}
        </h3>
        <StatusBadge status={award.status} />
      </div>
      <dl className="grid gap-3 text-sm">
        <Detail label={t.organization.participant} value={award.participantName} />
        <Detail label={t.awards.event} value={award.event.title} />
        <Detail label={t.awards.date} value={formatDate(award.event.date)} />
        <Detail label={t.awards.documentNumber} value={award.documentNumber} mono />
        <Detail label={t.organization.issuedAt} value={formatTimestampDate(award.createdAt)} />
      </dl>
    </article>
  );
}
