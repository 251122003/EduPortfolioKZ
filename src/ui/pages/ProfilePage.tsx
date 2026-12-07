import type { ReactElement } from 'react';
import { useLocation } from 'react-router-dom';
import { useT } from '../../i18n';
import { PageTitle } from '../components/PageTitle';
import { useAwardsStore } from '../../stores/awardsStore';
import { MyAwardsContainer } from '../containers/MyAwardsContainer';
import { ShareLinksContainer } from '../containers/ShareLinksContainer';

/** State passed to /me right after registration. */
export interface ProfilePageState {
  guardianConsentRequired: boolean;
}

function needsGuardianConsent(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'guardianConsentRequired' in state &&
    state.guardianConsentRequired === true
  );
}

export function ProfilePage(): ReactElement {
  const t = useT();
  const location = useLocation();
  const awards = useAwardsStore((state) => state.awards);

  return (
    <div className="space-y-6">
      {needsGuardianConsent(location.state) && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
          {t.profile.guardianConsent}
        </p>
      )}
      <PageTitle>{t.awards.title}</PageTitle>
      <MyAwardsContainer />
      {/* UC-3 needs at least one award; on 403 or an error the block is not shown and sends nothing. */}
      {awards !== null && awards.length > 0 && <ShareLinksContainer awards={awards} />}
    </div>
  );
}
