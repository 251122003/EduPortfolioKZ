import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import { useSessionStore } from '../../stores/sessionStore';
import { PageTitle } from '../components/PageTitle';
import { EventsContainer } from '../containers/EventsContainer';
import { IssueAwardForm } from '../containers/IssueAwardForm';
import { OrgAwardsContainer } from '../containers/OrgAwardsContainer';
import { OrgChangeRequestsContainer } from '../containers/OrgChangeRequestsContainer';

/** Organization area (UC-2). Opened only by the organization role (RequireRole in router.tsx). */
export function OrganizationPage(): ReactElement {
  const t = useT();
  const organization = useSessionStore((state) => state.user?.organization ?? null);
  // FR-2: the API refuses every request of an organization that is not verified, so do not call it.
  const verified = organization?.status === 'verified';

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <PageTitle>{t.pages.organization}</PageTitle>
        {organization !== null && <p className="text-ink/70">{organization.name}</p>}
      </div>
      {verified ? (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section aria-labelledby="org-events-title" className="space-y-4">
              <h2 id="org-events-title" className="text-xl font-semibold">
                {t.organization.eventsTitle}
              </h2>
              <EventsContainer />
            </section>
            <section aria-labelledby="org-issue-title" className="space-y-4">
              <h2 id="org-issue-title" className="text-xl font-semibold">
                {t.organization.issueTitle}
              </h2>
              <IssueAwardForm />
            </section>
          </div>
          <section aria-labelledby="org-awards-title" className="space-y-4">
            <h2 id="org-awards-title" className="text-xl font-semibold">
              {t.organization.awardsTitle}
            </h2>
            <OrgAwardsContainer />
          </section>
          <section aria-labelledby="org-change-requests-title" className="space-y-4">
            <h2 id="org-change-requests-title" className="text-xl font-semibold">
              {t.organization.changeRequests.myTitle}
            </h2>
            <OrgChangeRequestsContainer />
          </section>
        </>
      ) : (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
          {/* The session always has an organization for this role; pending is the safe fallback. */}
          {organization !== null && organization.status !== 'verified'
            ? t.organization.notVerifiedStatus[organization.status]
            : t.organization.notVerifiedStatus.pending}
        </p>
      )}
    </div>
  );
}
