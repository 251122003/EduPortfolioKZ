import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { getAnnouncements } from '../../api/announcements';
import { useT } from '../../i18n';
import type { EventAnnouncement } from '../../types/api';
import { AnnouncementCard } from '../components/AnnouncementCard';
import { EmptyIllustration } from '../components/EmptyIllustration';

type LoadState = { kind: 'loading' } | { kind: 'error' } | { kind: 'done'; announcements: EventAnnouncement[] };

/**
 * "Upcoming competitions" on the home page (BE-32): public GET /api/announcements, no sign-in.
 * Server data stays in this component (not in a store). The server order is kept.
 * A failed load shows a quiet text with a retry and does not affect the rest of the page.
 */
export function UpcomingEventsContainer(): ReactElement {
  const t = useT();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAnnouncements().then(
      ({ announcements }) => {
        if (!cancelled) setState({ kind: 'done', announcements });
      },
      () => {
        if (!cancelled) setState({ kind: 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  let body: ReactElement;
  if (state.kind === 'loading') {
    body = (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  } else if (state.kind === 'error') {
    body = (
      <div className="space-y-3">
        <p role="status" className="rounded-lg bg-white px-4 py-3 text-ink/70 shadow-sm">
          {t.home.upcomingError}
        </p>
        <button
          type="button"
          onClick={retry}
          className="min-h-11 rounded-lg border border-primary px-5 py-2 font-medium text-primary hover:bg-primary/5"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  } else if (state.announcements.length === 0) {
    body = (
      <div className="space-y-3 rounded-lg bg-white px-4 py-6 text-center shadow-sm">
        <EmptyIllustration />
        <p className="text-ink/70">{t.home.upcomingEmpty}</p>
      </div>
    );
  } else {
    body = (
      <ul aria-label={t.home.upcomingListLabel} className="grid gap-4 sm:grid-cols-2">
        {state.announcements.map((announcement) => (
          <li key={announcement.id}>
            <AnnouncementCard announcement={announcement} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="upcoming-title" className="space-y-6">
      <h2 id="upcoming-title" className="text-2xl font-semibold text-ink">
        {t.home.upcomingTitle}
      </h2>
      {body}
    </section>
  );
}
