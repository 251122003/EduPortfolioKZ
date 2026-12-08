import type { ReactElement } from 'react';
import { subjectText, useT } from '../../i18n';
import type { EventAnnouncement } from '../../types/api';
import { isHttpsRegistrationUrl } from '../../validation/registrationUrl';
import { formatDate } from '../format';

/**
 * One upcoming competition on the home page (BE-32). Organization data is shown as entered.
 * The registration link is shown only when it passes the same HTTPS rule as the form and the
 * server, and opens in a new tab without access to this page (noopener noreferrer).
 */
export function AnnouncementCard({ announcement }: { announcement: EventAnnouncement }): ReactElement {
  const t = useT();
  const titleId = `announcement-${announcement.id}`;
  const { registrationUrl } = announcement;
  const showLink = registrationUrl !== null && isHttpsRegistrationUrl(registrationUrl);

  return (
    <article aria-labelledby={titleId} className="flex h-full flex-col gap-2 rounded-xl bg-white p-5 shadow-sm">
      <h3 id={titleId} className="font-semibold text-ink">
        {announcement.title}
      </h3>
      <p className="text-sm text-ink/70">
        {formatDate(announcement.date)} · {t.awards.levels[announcement.level]} · {subjectText(announcement.subject)}
      </p>
      <p className="text-sm text-ink/70">{t.home.upcomingOrganizer(announcement.organization.name)}</p>
      {announcement.description !== null && (
        <p className="whitespace-pre-line text-sm text-ink">{announcement.description}</p>
      )}
      {announcement.registrationDeadline !== null && (
        <p className="text-sm text-ink/70">{t.home.upcomingDeadline(formatDate(announcement.registrationDeadline))}</p>
      )}
      {showLink && (
        <a
          href={registrationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-auto inline-flex min-h-11 items-center font-medium text-primary underline hover:text-primary-dark"
        >
          {t.home.upcomingRegister}{' '}
          <span className="sr-only">{t.home.opensInNewTab}</span>
        </a>
      )}
    </article>
  );
}
