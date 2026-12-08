import { type ReactElement, useId, useRef, useState } from 'react';
import { downloadAwardCertificate } from '../../api/awards';
import { ApiError } from '../../api/http';
import { errorText, useT } from '../../i18n';
import type { Messages } from '../../i18n/ru';
import { useLanguageStore } from '../../stores/languageStore';
import { useShareLinksStore } from '../../stores/shareLinksStore';

const FALLBACK_FILE_NAME = 'EduPortfolio-award.pdf';

interface DownloadCertificateButtonProps {
  awardId: string;
}

/** Text for a failed download, chosen by error code; the server message is never shown. */
function failureText(t: Messages, code: string): string {
  switch (code) {
    case 'GUARDIAN_CONSENT_REQUIRED':
      return t.awards.pdf.consentRequired;
    case 'NOT_FOUND':
      return t.awards.pdf.notFound;
    case 'AWARD_REVOKED':
      return t.awards.pdf.revoked;
    default:
      return errorText(code);
  }
}

/** Saves a Blob under the given name through a temporary link. */
function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * "Download PDF" for one own award that is not revoked (BE-33). The server makes a new 365-day
 * share link for the QR code, so "My links" is loaded again after a download.
 */
export function DownloadCertificateButton({ awardId }: DownloadCertificateButtonProps): ReactElement {
  const t = useT();
  const language = useLanguageStore((state) => state.language);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A second click before React re-renders the disabled button must not send a second request.
  const running = useRef(false);
  const hintId = useId();

  async function download(): Promise<void> {
    if (running.current) return;
    running.current = true;
    setLoading(true);
    setError(null);
    try {
      const file = await downloadAwardCertificate(awardId, language);
      saveFile(file.blob, file.fileName ?? FALLBACK_FILE_NAME);
      void useShareLinksStore.getState().load();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.code : 'UNKNOWN');
    } finally {
      running.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void download()}
        disabled={loading}
        aria-describedby={hintId}
        className="min-h-11 rounded-lg border border-primary px-4 py-2 font-medium text-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? t.awards.pdf.preparing : t.awards.pdf.download}
      </button>
      <p id={hintId} className="text-xs text-ink/60">
        {t.awards.pdf.hint}
      </p>
      {error !== null && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {failureText(t, error)}
        </p>
      )}
    </div>
  );
}
