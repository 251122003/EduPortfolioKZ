import type { ReactElement } from 'react';
import { t } from '../../i18n';
import { StubPage } from '../components/StubPage';

/** Placeholder for the organization area; the real page is FE-12. */
export function OrganizationPage(): ReactElement {
  return <StubPage title={t.pages.organization} />;
}
