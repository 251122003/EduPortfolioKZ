import { type ReactElement, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../../api/http';
import { getVerification } from '../../api/shareLinks';
import { errorText, getT, useT } from '../../i18n';
import type { VerificationResponse } from '../../types/api';
import { PageTitle } from '../components/PageTitle';
import { VerifyAwardCard } from '../components/VerifyAwardCard';
import { formatTimestampDate } from '../format';

type LoadState =
  | { token: string; kind: 'done'; data: VerificationResponse }
  | { token: string; kind: 'error'; code: string };

/** Text for a failed load. A 404 and a malformed token (422) get the same neutral text (UC-3 A2). */
function failureText(code: string): string {
  const t = getT();
  switch (code) {
    case 'NOT_FOUND':
    case 'VALIDATION_ERROR':
      return t.verify.notFound;
    case 'SHARE_LINK_GONE':
      return t.verify.gone;
    case 'TOO_MANY_REQUESTS':
      return t.verify.tooMany;
    default:
      return errorText(code);
  }
}

/** Public page of a share link (UC-3, FR-17): no sign-in, no IIN, phone or ids. */
export function VerifyPage(): ReactElement {
  const t = useT();
  const { token = '' } = useParams();
  const [state, setState] = useState<LoadState | null>(null);

  useEffect(() => {
    let cancelled = false;
    getVerification(token).then(
      (data) => {
        if (!cancelled) setState({ token, kind: 'done', data });
      },
      (error: unknown) => {
        if (!cancelled) setState({ token, kind: 'error', code: error instanceof ApiError ? error.code : 'UNKNOWN' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  // A result of another token (the address changed) counts as loading.
  const current = state !== null && state.token === token ? state : null;

  let body: ReactElement;
  if (current === null) {
    body = (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  } else if (current.kind === 'error') {
    body = (
      <p role="alert" className="rounded-lg border border-ink/10 bg-white px-4 py-6 text-center text-lg shadow-sm">
        {failureText(current.code)}
      </p>
    );
  } else {
    const { data } = current;
    body = (
      <div className="space-y-6">
        <div className="space-y-1 rounded-xl bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-wide text-ink/70">{t.verify.student}</p>
          <p className="text-lg font-semibold">{data.studentName}</p>
          <p className="text-sm text-ink/70">{t.verify.validUntil(formatTimestampDate(data.expiresAt))}</p>
        </div>
        {data.awards.length === 0 ? (
          <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.verify.empty}</p>
        ) : (
          <ul aria-label={t.verify.awardsLabel} className="space-y-4">
            {data.awards.map((award, index) => (
              // The response has no ids on purpose (FR-17); the order is fixed by the server.
              <li key={index}>
                <VerifyAwardCard award={award} titleId={`verify-award-${index}`} />
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <PageTitle>{t.pages.verify}</PageTitle>
      {body}
    </section>
  );
}
