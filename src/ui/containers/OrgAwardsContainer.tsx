import { type ReactElement, useEffect } from 'react';
import { errorText, getT, useT } from '../../i18n';
import { useOrganizationStore } from '../../stores/organizationStore';
import { OrgAwardCard } from '../components/OrgAwardCard';

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function noRetryText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
  };
}

/** Loads the organization's awards and shows loading, error, empty or the list. */
export function OrgAwardsContainer(): ReactElement {
  const t = useT();
  const awards = useOrganizationStore((state) => state.awards);
  const loading = useOrganizationStore((state) => state.loading);
  const error = useOrganizationStore((state) => state.error);
  const loadAwards = useOrganizationStore((state) => state.loadAwards);

  useEffect(() => {
    void loadAwards();
  }, [loadAwards]);

  const fixedText = error === null ? undefined : noRetryText()[error];
  if (fixedText !== undefined) {
    return (
      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
        {fixedText}
      </p>
    );
  }

  if (error !== null) {
    return (
      <div className="space-y-3">
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {errorText(error)}
        </p>
        <button
          type="button"
          onClick={() => void loadAwards()}
          disabled={loading}
          className="rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  }

  if (awards === null) {
    return (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  }

  if (awards.length === 0) {
    return <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.organization.empty}</p>;
  }

  return (
    <ul aria-label={t.organization.listLabel} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {awards.map((award) => (
        <li key={award.id}>
          <OrgAwardCard award={award} />
        </li>
      ))}
    </ul>
  );
}
