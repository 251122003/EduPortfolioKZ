import { toDataURL } from 'qrcode';
import { type ReactElement, useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { formatTimestampDate } from '../format';

interface ShareLinkResultProps {
  url: string;
  /** ISO 8601 timestamp. */
  expiresAt: string;
  onDone: () => void;
}

type CopyState = 'idle' | 'copied' | 'failed';

/** QR image of the url, built in the browser (FR-16); null while building, 'failed' on error. */
function useQrDataUrl(url: string): string | null | 'failed' {
  const [qr, setQr] = useState<{ url: string; value: string | 'failed' } | null>(null);

  useEffect(() => {
    let cancelled = false;
    toDataURL(url, { width: 240, margin: 1 }).then(
      (value) => {
        if (!cancelled) setQr({ url, value });
      },
      () => {
        if (!cancelled) setQr({ url, value: 'failed' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  return qr !== null && qr.url === url ? qr.value : null;
}

/** The new link, shown once: url, copy button and QR code (UC-3 step 2, A5). */
export function ShareLinkResult({ url, expiresAt, onDone }: ShareLinkResultProps): ReactElement {
  const t = useT();
  const qr = useQrDataUrl(url);
  const [copy, setCopy] = useState<CopyState>('idle');

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  }

  return (
    <section
      aria-labelledby="share-result-title"
      className="space-y-4 rounded-xl border border-primary/30 bg-white p-5 shadow-sm"
    >
      <h3 id="share-result-title" className="text-lg font-semibold">
        {t.share.resultTitle}
      </h3>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 font-medium text-amber-900">
        {t.share.onceWarning}
      </p>
      <div className="space-y-1">
        <label htmlFor="share-result-url" className="block text-sm font-medium text-ink">
          {t.share.url}
        </label>
        <input
          id="share-result-url"
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
          className="min-h-11 w-full rounded-lg border border-ink/20 bg-ink/5 px-3 py-2 font-mono text-sm text-ink"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="min-h-11 rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark"
        >
          {t.share.copy}
        </button>
        <p aria-live="polite" className={copy === 'failed' ? 'text-sm text-red-700' : 'text-sm text-green-800'}>
          {copy === 'copied' && t.share.copied}
          {copy === 'failed' && t.share.copyFailed}
        </p>
      </div>
      <p className="text-sm text-ink/70">{t.share.validUntil(formatTimestampDate(expiresAt))}</p>
      {qr === 'failed' ? (
        <p className="text-sm text-ink/70">{t.share.qrFailed}</p>
      ) : (
        qr !== null && (
          <div className="flex flex-col items-start gap-3">
            <img src={qr} alt={t.share.qrAlt} width={240} height={240} className="max-w-full" />
            {/* A fixed name: no token and no student data in the file name. */}
            <a
              href={qr}
              download="eduportfolio-qr.png"
              className="inline-flex min-h-11 items-center rounded-lg border border-primary px-5 py-2 font-medium text-primary hover:bg-primary/5"
            >
              {t.share.downloadQr}
            </a>
          </div>
        )
      )}
      <button
        type="button"
        onClick={onDone}
        className="min-h-11 rounded-lg border border-ink/20 px-5 py-2 font-medium text-ink hover:bg-ink/5"
      >
        {t.share.done}
      </button>
    </section>
  );
}
