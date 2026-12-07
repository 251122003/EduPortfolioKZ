import { type ReactElement, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { errorText, useT } from '../../i18n';
import { useShareLinksStore } from '../../stores/shareLinksStore';
import type { ShareLinkCreatedResponse, StudentAward } from '../../types/api';
import { ShareLinkItem } from '../components/ShareLinkItem';
import { ShareLinkResult } from '../components/ShareLinkResult';
import { CreateShareLinkForm } from './CreateShareLinkForm';

/** Own share links: loading, error, empty or the list with "revoke". */
function ShareLinksList(): ReactElement {
  const t = useT();
  const links = useShareLinksStore((state) => state.links);
  const error = useShareLinksStore((state) => state.error);
  const load = useShareLinksStore((state) => state.load);
  const revoke = useShareLinksStore((state) => state.revoke);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Blocks a second revoke before React re-renders the disabled button.
  const inFlight = useRef(false);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRevoke(id: string): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setRevokingId(id);
    setRevokeError(null);
    setNotice(null);
    try {
      await revoke(id);
      setNotice(t.share.revoked);
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : 'UNKNOWN';
      setRevokeError(errorText(code));
      // The link is gone or not ours: the list on the screen is out of date.
      if (code === 'NOT_FOUND') void load();
    } finally {
      inFlight.current = false;
      setRevokingId(null);
    }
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
          onClick={() => void load()}
          className="min-h-11 rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  } else if (links === null) {
    body = (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  } else if (links.length === 0) {
    body = <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.share.linksEmpty}</p>;
  } else {
    body = (
      <ul aria-label={t.share.linksTitle} className="space-y-3">
        {links.map((link) => (
          <li key={link.id}>
            <ShareLinkItem
              link={link}
              busy={revokingId !== null}
              onRevoke={() => void handleRevoke(link.id)}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="text-lg font-semibold">{t.share.linksTitle}</h3>
      {revokeError !== null && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {revokeError}
        </p>
      )}
      {notice !== null && (
        <p role="status" className="text-sm text-green-800">
          {notice}
        </p>
      )}
      {body}
    </div>
  );
}

interface ShareLinksContainerProps {
  awards: StudentAward[];
}

/** "Share awards" block of /me (UC-3, FR-13 – FR-16). */
export function ShareLinksContainer({ awards }: ShareLinksContainerProps): ReactElement {
  const t = useT();
  // Kept only here, never in a store: the link with its token is shown once.
  const [created, setCreated] = useState<ShareLinkCreatedResponse | null>(null);

  return (
    <section aria-labelledby="share-title" className="space-y-4">
      <h2 id="share-title" className="text-xl font-semibold">
        {t.share.title}
      </h2>
      <p className="text-ink/70">{t.share.intro}</p>
      {created !== null && (
        <ShareLinkResult url={created.url} expiresAt={created.expiresAt} onDone={() => setCreated(null)} />
      )}
      <CreateShareLinkForm awards={awards} onCreated={setCreated} />
      <ShareLinksList />
    </section>
  );
}
