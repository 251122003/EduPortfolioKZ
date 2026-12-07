import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { errorText, getT, useT } from '../../i18n';
import {
  type ChangeRequestNotice,
  type RunningDecision,
  useAdminChangeRequestsStore,
} from '../../stores/adminChangeRequestsStore';
import type { AdminChangeRequest, ChangeRequestStatusName } from '../../types/api';
import { TextAreaField } from '../components/FormField';
import { awardTitle, formatDate, formatTimestampDate } from '../format';

const statusClass: Record<ChangeRequestStatusName, string> = {
  pending: 'bg-amber-100 text-amber-900',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
};

// Limit of the server (reviewChangeRequestSchema).
const MAX_COMMENT = 1000;

const primaryClass =
  'min-h-11 w-full rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50 sm:w-auto';
const secondaryClass =
  'min-h-11 w-full rounded-lg border border-gray-300 bg-white px-5 font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50 sm:w-auto';

function noticeText(notice: ChangeRequestNotice): string {
  const t = getT();
  if (notice.kind === 'done') return t.admin.changeRequests.done[notice.decision](notice.documentNumber);
  return notice.code === 'NOT_FOUND' ? t.admin.changeRequests.notFound : errorText(notice.code);
}

function Notice({ notice }: { notice: ChangeRequestNotice }): ReactElement {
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

interface RejectFormProps {
  id: string;
  running: RunningDecision | null;
  onReject: (comment: string) => void;
  onCancel: () => void;
}

/** The required comment of a rejection (UC-4 A3); nothing is sent while it is empty. */
function RejectForm({ id, running, onReject, onCancel }: RejectFormProps): ReactElement {
  const t = useT();
  const texts = t.admin.changeRequests;
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fieldId = `reject-comment-${id}`;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = comment.trim();
    if (trimmed === '') {
      setError(t.form.required);
      document.getElementById(fieldId)?.focus();
      return;
    }
    setError(null);
    onReject(trimmed);
  }

  return (
    <form noValidate onSubmit={handleSubmit} aria-label={texts.reject} className="space-y-3">
      <TextAreaField
        id={fieldId}
        label={texts.comment}
        hint={texts.commentHint}
        error={error}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        maxLength={MAX_COMMENT}
        required
      />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={running !== null} className={primaryClass}>
          {running?.id === id && running.decision === 'reject' ? t.admin.running : texts.confirmReject}
        </button>
        <button type="button" onClick={onCancel} disabled={running !== null} className={secondaryClass}>
          {texts.cancel}
        </button>
      </div>
    </form>
  );
}

interface RequestCardProps {
  request: AdminChangeRequest;
  /** The decision that runs now, on any card: one request at a time. */
  running: RunningDecision | null;
  rejecting: boolean;
  onApprove: () => void;
  onStartReject: () => void;
  onReject: (comment: string) => void;
  onCancelReject: () => void;
}

function RequestCard({
  request,
  running,
  rejecting,
  onApprove,
  onStartReject,
  onReject,
  onCancelReject,
}: RequestCardProps): ReactElement {
  const t = useT();
  const texts = t.admin.changeRequests;
  const { award } = request;
  return (
    <article
      aria-label={`${texts.types[request.type]} — ${award.documentNumber}`}
      className="space-y-3 rounded-xl border border-ink/10 bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold">{texts.types[request.type]}</h3>
          <p className="text-sm text-ink/70">{texts.createdAt(formatTimestampDate(request.createdAt))}</p>
        </div>
        <p className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[request.status]}`}>
          <span className="sr-only">{texts.statusLabel}: </span>
          {texts.status[request.status]}
        </p>
      </div>

      <div>
        <p className="text-sm font-medium">{texts.reasonLabel}</p>
        <p className="whitespace-pre-line break-words">{request.reason}</p>
      </div>

      <p className="font-medium">
        {award.event.title} · {awardTitle(award)}
      </p>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-ink/70">{t.awards.organization}: </dt>
          <dd className="inline break-words">{request.organization.name}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.documentNumber}: </dt>
          <dd className="inline break-words">{award.documentNumber}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.date}: </dt>
          <dd className="inline">{formatDate(award.event.date)}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.level}: </dt>
          <dd className="inline">{t.awards.levels[award.event.level]}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{texts.awardStatus}: </dt>
          <dd className="inline">{t.awards.status[award.status]}</dd>
        </div>
        {request.reviewComment !== null && (
          <div className="sm:col-span-2">
            <dt className="inline text-ink/70">{texts.reviewComment}: </dt>
            <dd className="inline whitespace-pre-line break-words">{request.reviewComment}</dd>
          </div>
        )}
      </dl>

      {request.status === 'pending' &&
        (rejecting ? (
          <RejectForm id={request.id} running={running} onReject={onReject} onCancel={onCancelReject} />
        ) : (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={onApprove} disabled={running !== null} className={primaryClass}>
              {running?.id === request.id && running.decision === 'approve' ? t.admin.running : texts.approve}
            </button>
            <button type="button" onClick={onStartReject} disabled={running !== null} className={secondaryClass}>
              {texts.reject}
            </button>
          </div>
        ))}
    </article>
  );
}

/** UC-4 steps 3–4, A3 (FE-23): change requests of organizations for the Admin to approve or reject. */
export function AdminChangeRequestsContainer(): ReactElement {
  const t = useT();
  const requests = useAdminChangeRequestsStore((state) => state.requests);
  const loading = useAdminChangeRequestsStore((state) => state.loading);
  const error = useAdminChangeRequestsStore((state) => state.error);
  const running = useAdminChangeRequestsStore((state) => state.running);
  const notice = useAdminChangeRequestsStore((state) => state.notice);
  const loadRequests = useAdminChangeRequestsStore((state) => state.loadRequests);
  const review = useAdminChangeRequestsStore((state) => state.review);
  // The card whose rejection comment is open; one at a time.
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  useEffect(() => {
    // A notice from an earlier visit is out of date.
    useAdminChangeRequestsStore.setState({ notice: null });
    void loadRequests();
  }, [loadRequests]);

  async function reject(id: string, comment: string): Promise<void> {
    if (await review(id, 'reject', comment)) setRejectingId(null);
  }

  let body: ReactElement;
  if (error !== null) {
    body = (
      <div className="space-y-3">
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {errorText(error)}
        </p>
        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  } else if (requests === null) {
    body = (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  } else if (requests.length === 0) {
    body = (
      <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.admin.changeRequests.empty}</p>
    );
  } else {
    body = (
      <ul aria-label={t.admin.changeRequests.listLabel} className="grid gap-3">
        {requests.map((request) => (
          <li key={request.id}>
            <RequestCard
              request={request}
              running={running}
              rejecting={rejectingId === request.id}
              onApprove={() => {
                setRejectingId(null);
                void review(request.id, 'approve');
              }}
              onStartReject={() => setRejectingId(request.id)}
              onReject={(comment) => void reject(request.id, comment)}
              onCancelReject={() => setRejectingId(null)}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="change-requests-title" className="space-y-3">
      <div className="space-y-1">
        <h2 id="change-requests-title" className="text-xl font-bold">
          {t.admin.changeRequests.title}
        </h2>
        <p className="text-ink/70">{t.admin.changeRequests.intro}</p>
      </div>
      {notice !== null && <Notice notice={notice} />}
      {body}
    </section>
  );
}
