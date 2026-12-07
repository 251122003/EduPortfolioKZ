import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import { PageTitle } from '../components/PageTitle';
import { AdminOrganizationsContainer } from '../containers/AdminOrganizationsContainer';

/** Admin area (FR-2, BE-09, BE-22): verify, reject, suspend and reinstate organizations. Opened only by the admin role (RequireRole in router.tsx). */
export function AdminPage(): ReactElement {
  const t = useT();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <PageTitle>{t.pages.admin}</PageTitle>
        <p className="text-ink/70">{t.admin.subtitle}</p>
      </div>
      <AdminOrganizationsContainer />
    </div>
  );
}
