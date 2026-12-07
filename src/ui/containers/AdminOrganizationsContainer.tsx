import { type ReactElement, useEffect } from 'react';
import { errorText, getT, useT } from '../../i18n';
import {
  type AdminAction,
  type AdminNotice,
  type RunningAction,
  useAdminOrganizationsStore,
} from '../../stores/adminOrganizationsStore';
import type { AdminOrganization, OrgStatusName } from '../../types/api';
import { formatTimestampDate } from '../format';

const statusClass: Record<OrgStatusName, string> = {
  pending: 'bg-amber-100 text-amber-900',
  verified: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  suspended: 'bg-gray-200 text-gray-800',
};

/** Allowed actions per status (§9.2); `rejected` is final. */
const actionsFor: Record<OrgStatusName, readonly AdminAction[]> = {
  pending: ['verify', 'reject'],
  verified: ['suspend'],
  suspended: ['reinstate'],
  rejected: [],
};

const actionClass: Record<AdminAction, string> = {
  verify: 'bg-primary text-white hover:bg-primary-dark',
  reinstate: 'bg-primary text-white hover:bg-primary-dark',
  reject: 'border border-red-300 bg-white text-red-800 hover:bg-red-50',
  suspend: 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50',
};

const summaryStatuses: readonly OrgStatusName[] = ['pending', 'verified', 'rejected', 'suspended'];

function noticeText(notice: AdminNotice): string {
  const t = getT();
  if (notice.kind === 'done') return t.admin.done[notice.action](notice.name);
  return notice.code === 'NOT_FOUND' ? t.admin.notFound : errorText(notice.code);
}

function Notice({ notice }: { notice: AdminNotice }): ReactElement {
  if (notice.kind === 'done') {
    return (
      <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 font-medium text-green-800">
        {noticeText(notice)}
      </p>
    );
  }
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
      {noticeText(notice)}
    </p>
  );
}

function Summary({ organizations }: { organizations: AdminOrganization[] }): ReactElement {
  const t = useT();
  const count = (status: OrgStatusName): number => organizations.filter((item) => item.status === status).length;
  const label: Record<OrgStatusName, string> = {
    pending: t.admin.pendingCount,
    verified: t.admin.verifiedCount,
    rejected: t.admin.rejectedCount,
    suspended: t.admin.suspendedCount,
  };
  return (
    <section aria-label={t.admin.summaryLabel}>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {summaryStatuses.map((status) => (
          <div key={status} className="rounded-xl bg-white p-4 shadow-sm">
            <dt className="text-sm text-ink/70">{label[status]}</dt>
            <dd className="text-3xl font-bold text-primary">{count(status)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface OrganizationCardProps {
  organization: AdminOrganization;
  /** The status change that runs now, on any card: one request at a time. */
  running: RunningAction | null;
  onAction: (id: string, action: AdminAction) => void;
}

function OrganizationCard({ organization, running, onAction }: OrganizationCardProps): ReactElement {
  const t = useT();
  const actions = actionsFor[organization.status];
  return (
    <article
      aria-label={organization.name}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/10 bg-white p-4 shadow-sm"
    >
      <div className="min-w-0">
        <h2 className="break-words text-lg font-semibold">{organization.name}</h2>
        <p className="text-sm text-ink/70">{t.admin.addedAt(formatTimestampDate(organization.createdAt))}</p>
      </div>
      <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
        <p className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[organization.status]}`}>
          <span className="sr-only">{t.admin.statusLabel}: </span>
          {t.admin.status[organization.status]}
        </p>
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            onClick={() => onAction(organization.id, action)}
            disabled={running !== null}
            className={`min-h-11 w-full rounded-lg px-5 font-medium disabled:opacity-50 sm:w-auto ${actionClass[action]}`}
          >
            {running?.id === organization.id && running.action === action ? t.admin.running : t.admin.actions[action]}
          </button>
        ))}
      </div>
    </article>
  );
}

/** Loads all organizations and shows loading, error, empty or the summary and the list. */
export function AdminOrganizationsContainer(): ReactElement {
  const t = useT();
  const organizations = useAdminOrganizationsStore((state) => state.organizations);
  const loading = useAdminOrganizationsStore((state) => state.loading);
  const error = useAdminOrganizationsStore((state) => state.error);
  const running = useAdminOrganizationsStore((state) => state.running);
  const notice = useAdminOrganizationsStore((state) => state.notice);
  const loadOrganizations = useAdminOrganizationsStore((state) => state.loadOrganizations);
  const changeStatus = useAdminOrganizationsStore((state) => state.changeStatus);

  useEffect(() => {
    // A notice from an earlier visit is out of date.
    useAdminOrganizationsStore.setState({ notice: null });
    void loadOrganizations();
  }, [loadOrganizations]);

  const noticeBlock = notice === null ? null : <Notice notice={notice} />;

  if (error !== null) {
    return (
      <div className="space-y-3">
        {noticeBlock}
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {errorText(error)}
        </p>
        <button
          type="button"
          onClick={() => void loadOrganizations()}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  }

  if (organizations === null) {
    return (
      <div className="space-y-3">
        {noticeBlock}
        <p role="status" className="text-ink/70">
          {t.common.loading}
        </p>
      </div>
    );
  }

  if (organizations.length === 0) {
    return (
      <div className="space-y-3">
        {noticeBlock}
        <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.admin.empty}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Summary organizations={organizations} />
      {noticeBlock}
      <ul aria-label={t.admin.listLabel} className="grid gap-3">
        {organizations.map((organization) => (
          <li key={organization.id}>
            <OrganizationCard
              organization={organization}
              running={running}
              onAction={(id, action) => void changeStatus(id, action)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
