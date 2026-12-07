import type { ReactElement, ReactNode } from 'react';
import { useT } from '../../i18n';
import type { OrganizationAward } from '../../types/api';
import { awardTitle, formatDate, formatTimestampDate } from '../format';
import { Detail, StatusBadge } from './AwardParts';

interface OrgAwardCardProps {
  award: OrganizationAward;
  /** Opens the edit form (UC-4 A1); without it the card has no "Edit" button. */
  onEdit?: () => void;
  /** Disables "Edit" and "Request a change", e.g. while another award has an open form. */
  editDisabled?: boolean;
  /** Opens the change request form (UC-4 step 1); without it the card has no such button. */
  onRequestChange?: () => void;
  /** The open form (edit or change request); shown instead of the details. */
  editForm?: ReactNode;
  /** Short result of the last edit, e.g. "award corrected". */
  notice?: string | null;
}

/** One award issued by the organization. Revoked awards are muted and cannot be edited. */
export function OrgAwardCard({
  award,
  onEdit,
  editDisabled = false,
  onRequestChange,
  editForm,
  notice,
}: OrgAwardCardProps): ReactElement {
  const t = useT();
  const revoked = award.status === 'revoked';
  const titleId = `org-award-${award.id}-title`;
  const editing = editForm !== undefined && editForm !== null;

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
      {editing ? (
        editForm
      ) : (
        <div className="space-y-4">
          <dl className="grid gap-3 text-sm">
            <Detail label={t.organization.participant} value={award.participantName} />
            <Detail label={t.awards.event} value={award.event.title} />
            <Detail label={t.awards.date} value={formatDate(award.event.date)} />
            <Detail label={t.awards.documentNumber} value={award.documentNumber} mono />
            <Detail label={t.organization.issuedAt} value={formatTimestampDate(award.createdAt)} />
          </dl>
          {notice && (
            <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
              {notice}
            </p>
          )}
          {!revoked && (onEdit !== undefined || onRequestChange !== undefined) && (
            // One column on phones; side by side, wrapping in narrow cards, from 640 px.
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {onEdit !== undefined && (
                <button
                  type="button"
                  onClick={onEdit}
                  disabled={editDisabled}
                  className="min-h-11 w-full rounded-lg border border-primary px-5 py-2 font-medium text-primary hover:bg-primary/5 disabled:opacity-50 sm:w-auto"
                >
                  {t.organization.edit}
                </button>
              )}
              {onRequestChange !== undefined && (
                <button
                  type="button"
                  onClick={onRequestChange}
                  disabled={editDisabled}
                  className="min-h-11 w-full rounded-lg border border-ink/20 px-5 py-2 font-medium text-ink hover:bg-ink/5 disabled:opacity-50 sm:w-auto"
                >
                  {t.organization.changeRequests.request}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
