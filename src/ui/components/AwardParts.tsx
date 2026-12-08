import type { ReactElement, ReactNode } from 'react';
import { useT } from '../../i18n';
import type { StudentAward } from '../../types/api';

type AwardStatus = StudentAward['status'];

const statusClass: Record<AwardStatus, string> = {
  active: 'bg-green-100 text-green-800',
  corrected: 'bg-yellow-100 text-yellow-900',
  revoked: 'bg-red-100 text-red-800',
};

/** Award status as text and color; shared by the student and organization award cards. */
export function StatusBadge({ status }: { status: AwardStatus }): ReactElement {
  const t = useT();
  return (
    <p className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[status]}`}>
      <span className="sr-only">{t.awards.statusLabel}: </span>
      {t.awards.status[status]}
    </p>
  );
}

/** One label and value of a card; `mono` for document numbers. `value` may be a link. */
export function Detail({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}): ReactElement {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide opacity-70">{label}</dt>
      <dd className={mono ? 'font-mono' : undefined}>{value}</dd>
    </div>
  );
}
