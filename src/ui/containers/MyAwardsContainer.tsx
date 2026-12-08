import { type ReactElement, useEffect } from 'react';
import { errorText, useT } from '../../i18n';
import { useAwardsStore } from '../../stores/awardsStore';
import { AwardCard } from '../components/AwardCard';
import { AwardsSummary } from '../components/AwardsSummary';
import { DownloadCertificateButton } from './DownloadCertificateButton';

/** Loads the student's awards and shows loading, error, empty or the list. */
export function MyAwardsContainer(): ReactElement {
  const t = useT();
  const awards = useAwardsStore((state) => state.awards);
  const error = useAwardsStore((state) => state.error);
  const load = useAwardsStore((state) => state.load);

  useEffect(() => {
    void load();
  }, [load]);

  // 403 FORBIDDEN: an organization or admin opened the student page; retrying will not help.
  if (error === 'FORBIDDEN') {
    return (
      <p role="status" className="rounded-lg bg-white px-4 py-3 shadow-sm">
        {t.awards.forbidden}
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
          onClick={() => void load()}
          className="rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark"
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
    return <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.awards.empty}</p>;
  }

  const valid = awards.filter((award) => award.status !== 'revoked').length;

  return (
    <div className="space-y-6">
      <AwardsSummary total={awards.length} valid={valid} />
      <ul aria-label={t.awards.listLabel} className="space-y-4">
        {awards.map((award) => (
          <li key={award.id}>
            <AwardCard
              award={award}
              // BE-33: a revoked award gets no confirmation PDF (the server answers 409).
              actions={award.status === 'revoked' ? undefined : <DownloadCertificateButton awardId={award.id} />}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
