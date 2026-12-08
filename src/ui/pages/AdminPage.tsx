import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import { PageTitle } from '../components/PageTitle';
import { AdminAiFlagsContainer } from '../containers/AdminAiFlagsContainer';
import { AdminChangeRequestsContainer } from '../containers/AdminChangeRequestsContainer';
import { AdminFactsContainer } from '../containers/AdminFactsContainer';
import { AdminOrganizationsContainer } from '../containers/AdminOrganizationsContainer';

/**
 * Admin area: verify, reject, suspend and reinstate organizations (FR-2, BE-09, BE-22),
 * review AI flags (UC-5 step 4, FE-24) and change requests (UC-4, FE-23),
 * manage the facts of the week (BE-34).
 * Opened only by the admin role (RequireRole in router.tsx).
 */
export function AdminPage(): ReactElement {
  const t = useT();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <PageTitle>{t.pages.admin}</PageTitle>
        <p className="text-ink/70">{t.admin.subtitle}</p>
      </div>
      <AdminOrganizationsContainer />
      <AdminAiFlagsContainer />
      <AdminChangeRequestsContainer />
      <AdminFactsContainer />
    </div>
  );
}
