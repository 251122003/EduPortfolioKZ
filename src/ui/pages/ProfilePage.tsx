import type { ReactElement } from 'react';
import { useLocation } from 'react-router-dom';
import { useT } from '../../i18n';
import { useSessionStore } from '../../stores/sessionStore';
import { PageTitle } from '../components/PageTitle';
import { MyAwardsContainer } from '../containers/MyAwardsContainer';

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
  const fullName = useSessionStore((state) => state.user?.fullName ?? null);

  return (
    <div className="space-y-6">
      {needsGuardianConsent(location.state) && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
          {t.profile.guardianConsent}
        </p>
      )}
      <div className="space-y-1">
        <PageTitle>{t.awards.title}</PageTitle>
        {/* From the session (GET /auth/me), so it shows while awards load; none for an old session. */}
        {fullName && <p className="text-ink/70">{fullName}</p>}
      </div>
      <MyAwardsContainer />
    </div>
  );
}
