import { type ReactElement, useEffect } from 'react';
import { errorText, getT, useT } from '../../i18n';
import { useChangeRequestsStore } from '../../stores/changeRequestsStore';
import type { ChangeRequestStatusName, OrganizationChangeRequest } from '../../types/api';
import { formatDate, formatTimestampDate } from '../format';

const statusClass: Record<ChangeRequestStatusName, string> = {
  pending: 'bg-amber-100 text-amber-900',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
};

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function noRetryText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
  };
}

function RequestCard({ request }: { request: OrganizationChangeRequest }): ReactElement {
  const t = useT();
  const texts = t.organization.changeRequests;
  const { award } = request;
  return (
    <article
      aria-label={`${texts.types[request.type]} — ${award.documentNumber}`}
      className="space-y-3 rounded-xl bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">{texts.types[request.type]}</h3>
          <p className="text-sm text-ink/70">{texts.createdAt(formatTimestampDate(request.createdAt))}</p>
        </div>
        <p className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[request.status]}`}>
          <span className="sr-only">{texts.statusLabel}: </span>
          {texts.status[request.status]}
        </p>
      </div>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-ink/70">{texts.award}: </dt>
          <dd className="inline break-words">{award.event.title}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.date}: </dt>
          <dd className="inline">{formatDate(award.event.date)}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.documentNumber}: </dt>
          <dd className="inline break-words font-mono">{award.documentNumber}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="inline text-ink/70">{texts.reasonLabel}: </dt>
          <dd className="inline whitespace-pre-line break-words">{request.reason}</dd>
        </div>
        {request.reviewComment !== null && (
          <div className="sm:col-span-2">
            <dt className="inline text-ink/70">{texts.reviewComment}: </dt>
            <dd className="inline whitespace-pre-line break-words">{request.reviewComment}</dd>
          </div>
        )}
      </dl>
      {request.reviewedAt !== null && (
        <p className="text-sm text-ink/70">{texts.reviewedAt(formatTimestampDate(request.reviewedAt))}</p>
      )}
    </article>
  );
}

/** "My requests" on /org (FE-22): change requests of the organization and the Admin's decisions. */
export function OrgChangeRequestsContainer(): ReactElement {
  const t = useT();
  const requests = useChangeRequestsStore((state) => state.requests);
  const loading = useChangeRequestsStore((state) => state.loading);
  const error = useChangeRequestsStore((state) => state.error);
  const loadRequests = useChangeRequestsStore((state) => state.loadRequests);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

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
          onClick={() => void loadRequests()}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  }

  if (requests === null) {
    return (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  }

  if (requests.length === 0) {
    return (
      <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">
        {t.organization.changeRequests.empty}
      </p>
    );
  }

  return (
    <ul aria-label={t.organization.changeRequests.listLabel} className="grid gap-3">
      {requests.map((request) => (
        <li key={request.id}>
          <RequestCard request={request} />
        </li>
      ))}
    </ul>
  );
}
