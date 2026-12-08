import { type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPublicOrganizations } from '../../api/organizations';
import { useT } from '../../i18n';
import type { PublicOrganizationListItem } from '../../types/api';
import { EmptyIllustration } from '../components/EmptyIllustration';
import { initialsOf } from '../format';

type LoadState =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'done'; organizations: PublicOrganizationListItem[] };

/**
 * "Verified organizations" on the home page (FE-27): public GET /api/organizations, no sign-in.
 * Server data stays in this component (not in a store). The server order (by name) is kept.
 * A failed load shows a quiet text with a retry and does not affect the rest of the page.
 */
export function VerifiedOrganizationsContainer(): ReactElement {
  const t = useT();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // True while a request runs, so a retry never starts a second one in parallel.
  const pending = useRef(false);

  useEffect(() => {
    let cancelled = false;
    pending.current = true;
    getPublicOrganizations()
      .then(
        ({ organizations }) => {
          if (!cancelled) setState({ kind: 'done', organizations });
        },
        () => {
          if (!cancelled) setState({ kind: 'error' });
        },
      )
      .finally(() => {
        if (!cancelled) pending.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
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
          {t.home.organizationsError}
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
  } else if (state.organizations.length === 0) {
    body = (
      <div className="space-y-3 rounded-lg bg-white px-4 py-6 text-center shadow-sm">
        <EmptyIllustration />
        <p className="text-ink/70">{t.home.organizationsEmpty}</p>
      </div>
    );
  } else {
    body = (
      <ul aria-label={t.home.organizationsListLabel} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {state.organizations.map((organization) => (
          <li key={organization.id} className="min-w-0">
            <Link
              to={`/organizations/${encodeURIComponent(organization.id)}`}
              className="flex h-full min-h-11 items-center gap-4 rounded-xl bg-white p-4 shadow-sm hover:ring-2 hover:ring-primary/30"
            >
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-white"
              >
                {initialsOf(organization.name)}
              </span>
              <span className="min-w-0">
                {/* The name is shown as entered and never translated. */}
                <span className="block break-words font-semibold text-ink">{organization.name}</span>
                <span className="block text-sm text-ink/70">{t.organizationRegister.types[organization.type]}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="organizations-title" className="space-y-6">
      <h2 id="organizations-title" className="text-2xl font-semibold text-ink">
        {t.home.organizationsTitle}
      </h2>
      {body}
    </section>
  );
}
