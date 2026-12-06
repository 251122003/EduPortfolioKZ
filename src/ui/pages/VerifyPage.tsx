import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import { StubPage } from '../components/StubPage';

export function VerifyPage(): ReactElement {
  const t = useT();
  return <StubPage title={t.pages.verify} />;
}
