import type { ReactElement } from 'react';
import { useT } from '../../i18n';

interface AwardsSummaryProps {
  total: number;
  /** Awards that are not revoked (active and corrected). */
  valid: number;
}

export function AwardsSummary({ total, valid }: AwardsSummaryProps): ReactElement {
  const t = useT();
  return (
    <section aria-label={t.awards.summaryLabel}>
      <dl className="grid grid-cols-2 gap-4 sm:max-w-md">
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <dt className="text-sm text-ink/70">{t.awards.total}</dt>
          <dd className="text-3xl font-bold text-primary">{total}</dd>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <dt className="text-sm text-ink/70">{t.awards.valid}</dt>
          <dd className="text-3xl font-bold text-primary">{valid}</dd>
        </div>
      </dl>
    </section>
  );
}
