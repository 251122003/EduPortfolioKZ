import type { ReactElement } from 'react';
import { subjectText, t } from '../../i18n';
import type { StudentAward } from '../../types/api';

type AwardStatus = StudentAward['status'];

const statusClass: Record<AwardStatus, string> = {
  active: 'bg-green-100 text-green-800',
  corrected: 'bg-yellow-100 text-yellow-900',
  revoked: 'bg-red-100 text-red-800',
};

/** YYYY-MM-DD to DD.MM.YYYY. Splits the string instead of using Date, so time zones cannot shift the day. */
function formatDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}.${month}.${year}`;
}

function awardTitle(award: StudentAward): string {
  const type = t.awards.type[award.type];
  return award.place === null ? type : `${type} · ${t.awards.place(award.place)}`;
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }): ReactElement {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide opacity-70">{label}</dt>
      <dd className={mono ? 'font-mono' : undefined}>{value}</dd>
    </div>
  );
}

interface AwardCardProps {
  award: StudentAward;
}

/** One award of the student. Revoked awards are muted and show the reason when there is one. */
export function AwardCard({ award }: AwardCardProps): ReactElement {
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
        <p className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[award.status]}`}>
          <span className="sr-only">{t.awards.statusLabel}: </span>
          {t.awards.status[award.status]}
        </p>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <Detail label={t.awards.subject} value={subjectText(award.event.subject)} />
        <Detail label={t.awards.event} value={award.event.title} />
        <Detail label={t.awards.level} value={t.awards.levels[award.event.level]} />
        <Detail label={t.awards.organization} value={award.organization.name} />
        <Detail label={t.awards.date} value={formatDate(award.event.date)} />
        <Detail label={t.awards.documentNumber} value={award.documentNumber} mono />
        {revoked && award.revokeReason !== null && (
          <div className="sm:col-span-2">
            <Detail label={t.awards.revokeReason} value={award.revokeReason} />
          </div>
        )}
      </dl>
    </article>
  );
}
