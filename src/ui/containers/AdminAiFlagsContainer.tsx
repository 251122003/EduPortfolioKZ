import { type ReactElement, useEffect } from 'react';
import { errorText, getT, useT } from '../../i18n';
import { type AiFlagNotice, type RunningReview, useAdminAiFlagsStore } from '../../stores/adminAiFlagsStore';
import type { AdminAiFlag, AiFlagDecisionName, AiFlagReason, AiFlagStatusName } from '../../types/api';
import { awardTitle, formatDate, formatTimestampDate } from '../format';

const statusClass: Record<AiFlagStatusName, string> = {
  open: 'bg-amber-100 text-amber-900',
  confirmed: 'bg-red-100 text-red-800',
  dismissed: 'bg-gray-200 text-gray-800',
};

const decisions: readonly AiFlagDecisionName[] = ['confirmed', 'dismissed'];

const actionClass: Record<AiFlagDecisionName, string> = {
  confirmed: 'bg-primary text-white hover:bg-primary-dark',
  dismissed: 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50',
};

function noticeText(notice: AiFlagNotice): string {
  const t = getT();
  if (notice.kind === 'done') return t.admin.aiFlags.done[notice.status](notice.documentNumber);
  return notice.code === 'NOT_FOUND' ? t.admin.aiFlags.notFound : errorText(notice.code);
}

function Notice({ notice }: { notice: AiFlagNotice }): ReactElement {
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

/** A rule code as text; the model reason also lists the model's own words (not translated). */
function Reason({ reason }: { reason: AiFlagReason }): ReactElement {
  const t = useT();
  return (
    <li>
      {t.admin.aiFlags.reasons[reason.code]}
      {reason.source === 'llm' && reason.details.length > 0 && (
        <ul className="ml-5 list-disc text-ink/70">
          {reason.details.map((detail, index) => (
            <li key={index}>{detail}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

interface FlagCardProps {
  flag: AdminAiFlag;
  /** The decision that runs now, on any card: one request at a time. */
  running: RunningReview | null;
  onReview: (id: string, status: AiFlagDecisionName) => void;
}

function FlagCard({ flag, running, onReview }: FlagCardProps): ReactElement {
  const t = useT();
  const { award } = flag;
  return (
    <article
      aria-label={`${award.documentNumber} — ${award.event.title}`}
      className="space-y-3 rounded-xl border border-ink/10 bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold">{award.event.title}</h3>
          <p className="text-sm text-ink/70">{t.admin.aiFlags.createdAt(formatTimestampDate(flag.createdAt))}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
            {t.admin.aiFlags.score(flag.score.toFixed(2))}
          </p>
          <p className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[flag.status]}`}>
            <span className="sr-only">{t.admin.aiFlags.statusLabel}: </span>
            {t.admin.aiFlags.status[flag.status]}
          </p>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium">{t.admin.aiFlags.reasonsLabel}</p>
        <ul className="ml-5 list-disc">
          {flag.reasons.map((reason, index) => (
            <Reason key={index} reason={reason} />
          ))}
        </ul>
        <p className="text-sm text-ink/70">
          {flag.model === null ? t.admin.aiFlags.rulesOnly : t.admin.aiFlags.model(flag.model)}
        </p>
      </div>

      <p className="font-medium">{awardTitle(award)}</p>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-ink/70">{t.awards.documentNumber}: </dt>
          <dd className="inline break-words">{award.documentNumber}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.admin.aiFlags.awardStatus}: </dt>
          <dd className="inline">{t.awards.status[award.status]}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.organization}: </dt>
          <dd className="inline break-words">{award.organization.name}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.date}: </dt>
          <dd className="inline">{formatDate(award.event.date)}</dd>
        </div>
        <div>
          <dt className="inline text-ink/70">{t.awards.level}: </dt>
          <dd className="inline">{t.awards.levels[award.event.level]}</dd>
        </div>
      </dl>

      {flag.status === 'open' && (
        <div className="flex flex-wrap gap-3">
          {decisions.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => onReview(flag.id, status)}
              disabled={running !== null}
              className={`min-h-11 w-full rounded-lg px-5 font-medium disabled:opacity-50 sm:w-auto ${actionClass[status]}`}
            >
              {running?.id === flag.id && running.status === status ? t.admin.running : t.admin.aiFlags.actions[status]}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

/** UC-5 step 4 (FE-24): loads all AI flags and shows loading, error, empty or the list. */
export function AdminAiFlagsContainer(): ReactElement {
  const t = useT();
  const flags = useAdminAiFlagsStore((state) => state.flags);
  const loading = useAdminAiFlagsStore((state) => state.loading);
  const error = useAdminAiFlagsStore((state) => state.error);
  const running = useAdminAiFlagsStore((state) => state.running);
  const notice = useAdminAiFlagsStore((state) => state.notice);
  const loadFlags = useAdminAiFlagsStore((state) => state.loadFlags);
  const review = useAdminAiFlagsStore((state) => state.review);

  useEffect(() => {
    // A notice from an earlier visit is out of date.
    useAdminAiFlagsStore.setState({ notice: null });
    void loadFlags();
  }, [loadFlags]);

  let body: ReactElement;
  if (error !== null) {
    body = (
      <div className="space-y-3">
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {errorText(error)}
        </p>
        <button
          type="button"
          onClick={() => void loadFlags()}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  } else if (flags === null) {
    body = (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  } else if (flags.length === 0) {
    body = <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.admin.aiFlags.empty}</p>;
  } else {
    body = (
      <ul aria-label={t.admin.aiFlags.listLabel} className="grid gap-3">
        {flags.map((flag) => (
          <li key={flag.id}>
            <FlagCard flag={flag} running={running} onReview={(id, status) => void review(id, status)} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="ai-flags-title" className="space-y-3">
      <div className="space-y-1">
        <h2 id="ai-flags-title" className="text-xl font-bold">
          {t.admin.aiFlags.title}
        </h2>
        <p className="text-ink/70">{t.admin.aiFlags.intro}</p>
      </div>
      {notice !== null && <Notice notice={notice} />}
      {body}
    </section>
  );
}
