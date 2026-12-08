import { type ReactElement, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../../api/http';
import { getPublicOrganization } from '../../api/organizations';
import { errorText, subjectText, useT } from '../../i18n';
import type { PublicOrganization } from '../../types/api';
import { Detail } from '../components/AwardParts';
import { PageTitle } from '../components/PageTitle';
import { formatDate, initialsOf } from '../format';

type LoadState =
  | { key: string; kind: 'done'; data: PublicOrganization }
  | { key: string; kind: 'error'; code: string };

/** A 404 and a malformed id (422) mean the same for a visitor: there is no such organization. */
function isNotFound(code: string): boolean {
  return code === 'NOT_FOUND' || code === 'VALIDATION_ERROR';
}

/** Public page of a verified organization (FE-28): no sign-in, no staff, awards or students. */
export function PublicOrganizationPage(): ReactElement {
  const t = useT();
  const { id = '' } = useParams();
  // "Retry" bumps the attempt, which runs the request again.
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const key = `${id}#${attempt}`;

  useEffect(() => {
    let cancelled = false;
    getPublicOrganization(id).then(
      (data) => {
        if (!cancelled) setState({ key, kind: 'done', data });
      },
      (error: unknown) => {
        if (!cancelled) setState({ key, kind: 'error', code: error instanceof ApiError ? error.code : 'UNKNOWN' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, key]);

  // A result of another id or an earlier attempt counts as loading.
  const current = state !== null && state.key === key ? state : null;

  if (current === null || current.kind === 'error') {
    let body: ReactElement;
    if (current === null) {
      body = (
        <p role="status" className="text-ink/70">
          {t.common.loading}
        </p>
      );
    } else if (isNotFound(current.code)) {
      body = (
        <p role="alert" className="rounded-lg border border-ink/10 bg-white px-4 py-6 text-center text-lg shadow-sm">
          {t.publicOrganization.notFound}
        </p>
      );
    } else {
      body = (
        <div className="space-y-3">
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
            {errorText(current.code)}
          </p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark"
          >
            {t.awards.retry}
          </button>
        </div>
      );
    }
    return (
      <section className="space-y-6">
        <PageTitle>{t.pages.publicOrganization}</PageTitle>
        {body}
      </section>
    );
  }

  const { data } = current;
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 rounded-xl bg-white p-5 shadow-sm">
        <div
          aria-hidden="true"
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-bold text-white"
        >
          {initialsOf(data.name)}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="break-words text-2xl font-bold tracking-tight text-ink sm:text-3xl">{data.name}</h1>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail label={t.publicOrganization.type} value={t.organizationRegister.types[data.type]} />
            <Detail label={t.publicOrganization.contact} value={<span className="break-words">{data.contact}</span>} />
          </dl>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">{t.publicOrganization.events}</h2>
        {data.events.length === 0 ? (
          <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">
            {t.publicOrganization.eventsEmpty}
          </p>
        ) : (
          <ul aria-label={t.publicOrganization.events} className="space-y-3">
            {data.events.map((event, index) => (
              // Events have no ids in the public answer; the order is fixed by the server.
              <li key={index}>
                <article
                  aria-labelledby={`public-event-${index}`}
                  className="rounded-xl bg-white p-4 text-ink shadow-sm"
                >
                  <h3 id={`public-event-${index}`} className="mb-3 break-words font-semibold">
                    {event.title}
                  </h3>
                  <dl className="grid gap-3 text-sm sm:grid-cols-3">
                    <Detail label={t.awards.subject} value={subjectText(event.subject)} />
                    <Detail label={t.awards.level} value={t.awards.levels[event.level]} />
                    <Detail label={t.awards.date} value={formatDate(event.date)} />
                  </dl>
                </article>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
