import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import type { ShareLinkStatusName, StudentShareLink } from '../../types/api';
import { formatTimestampDate } from '../format';

const statusClass: Record<ShareLinkStatusName, string> = {
  active: 'bg-green-100 text-green-800',
  expired: 'bg-ink/10 text-ink/70',
  revoked: 'bg-red-100 text-red-800',
};

interface ShareLinkItemProps {
  link: StudentShareLink;
  /** A revoke request for this link is running. */
  busy: boolean;
  onRevoke: () => void;
}

/** One own share link: status, term, number of awards and "revoke" for an active link. */
export function ShareLinkItem({ link, busy, onRevoke }: ShareLinkItemProps): ReactElement {
  const t = useT();
  const created = formatTimestampDate(link.createdAt);

  return (
    <article aria-label={t.share.linkCreated(created)} className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="font-semibold">{t.share.linkCreated(created)}</h4>
        <p className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[link.status]}`}>
          <span className="sr-only">{t.share.statusLabel}: </span>
          {t.share.status[link.status]}
        </p>
      </div>
      <p className="text-sm text-ink/70">
        {link.revokedAt !== null
          ? t.share.revokedAt(formatTimestampDate(link.revokedAt))
          : t.share.validUntil(formatTimestampDate(link.expiresAt))}
        {' · '}
        {t.share.count(link.awardIds.length)}
      </p>
      {link.status === 'active' && (
        <button
          type="button"
          onClick={onRevoke}
          disabled={busy}
          aria-label={t.share.revokeLabel(created)}
          className="min-h-11 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-50 disabled:opacity-50"
        >
          {t.share.revoke}
        </button>
      )}
    </article>
  );
}
