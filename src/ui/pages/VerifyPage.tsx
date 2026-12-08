import { type ReactElement, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../../api/http';
import { getVerification } from '../../api/shareLinks';
import { errorText, getT, useT } from '../../i18n';
import type { VerificationResponse } from '../../types/api';
import { PageTitle } from '../components/PageTitle';
import { VerifyAwardCard } from '../components/VerifyAwardCard';
import { formatDate, formatTimestampDate } from '../format';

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

/** Today as DD.MM.YYYY in the local time zone. */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return formatDate(`${now.getFullYear()}-${month}-${day}`);
}

/** Public page of a share link (UC-3, FR-17): no sign-in, no IIN, phone or ids. */
export function VerifyPage(): ReactElement {
  const t = useT();
  const { token = '' } = useParams();
  const [state, setState] = useState<LoadState | null>(null);
  const [printDate, setPrintDate] = useState(today);

  // Ctrl+P skips the button, so the date of the printed sheet is refreshed right before printing.
  useEffect(() => {
    const refresh = (): void => setPrintDate(today());
    window.addEventListener('beforeprint', refresh);
    return () => window.removeEventListener('beforeprint', refresh);
  }, []);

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
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-11 rounded-lg border border-primary px-5 py-2 font-medium text-primary hover:bg-primary/5 print:hidden"
        >
          {t.verify.print}
        </button>
        <div className="space-y-1 rounded-xl bg-white p-5 shadow-sm print:border print:border-ink/40 print:shadow-none">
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
        {/* Only on paper: the address lets the reader of the sheet check it again (FE-29). */}
        <footer className="hidden break-inside-avoid text-sm print:block">
          <p className="font-medium">{t.verify.printedIn}</p>
          <p className="break-all">{window.location.href}</p>
          <p>{t.verify.printedOn(printDate)}</p>
        </footer>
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
