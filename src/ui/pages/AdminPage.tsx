import type { KeyboardEvent, ReactElement } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useT } from '../../i18n';
import { PageTitle } from '../components/PageTitle';
import { AdminAiFlagsContainer } from '../containers/AdminAiFlagsContainer';
import { AdminChangeRequestsContainer } from '../containers/AdminChangeRequestsContainer';
import { AdminFactsContainer } from '../containers/AdminFactsContainer';
import { AdminOrganizationsContainer } from '../containers/AdminOrganizationsContainer';

const adminTabs = ['organizations', 'change-requests', 'ai-flags', 'facts'] as const;
type AdminTab = (typeof adminTabs)[number];

/** The tab from `?tab=`; a missing or unknown value opens organizations. */
function parseTab(value: string | null): AdminTab {
  return adminTabs.find((tab) => tab === value) ?? 'organizations';
}

function tabPanel(tab: AdminTab): ReactElement {
  switch (tab) {
    case 'organizations':
      return <AdminOrganizationsContainer />;
    case 'change-requests':
      return <AdminChangeRequestsContainer />;
    case 'ai-flags':
      return <AdminAiFlagsContainer />;
    case 'facts':
      return <AdminFactsContainer />;
  }
}

/**
 * Admin area: verify, reject, suspend and reinstate organizations (FR-2, BE-09, BE-22),
 * review change requests (UC-4, FE-23) and AI flags (UC-5 step 4, FE-24),
 * manage the facts of the week (BE-34). One tab at a time, chosen by `?tab=`.
 * Opened only by the admin role (RequireRole in router.tsx).
 */
export function AdminPage(): ReactElement {
  const t = useT();
  const [searchParams, setSearchParams] = useSearchParams();
  const active = parseTab(searchParams.get('tab'));

  const labels: Record<AdminTab, string> = {
    organizations: t.admin.tabs.organizations,
    'change-requests': t.admin.tabs.changeRequests,
    'ai-flags': t.admin.tabs.aiFlags,
    facts: t.admin.tabs.facts,
  };

  function selectTab(next: AdminTab): void {
    if (next === active) return;
    setSearchParams({ tab: next }, { replace: true });
  }

  // Arrow keys, Home and End move between tabs (WAI-ARIA tabs pattern).
  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>): void {
    const index = adminTabs.indexOf(active);
    let nextIndex: number;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % adminTabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + adminTabs.length) % adminTabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = adminTabs.length - 1;
    else return;
    event.preventDefault();
    const next = adminTabs[nextIndex];
    selectTab(next);
    document.getElementById(`admin-tab-${next}`)?.focus();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <PageTitle>{t.pages.admin}</PageTitle>
        <p className="text-ink/70">{t.admin.subtitle}</p>
      </div>
      <div role="tablist" aria-label={t.admin.tabs.label} className="flex gap-1 overflow-x-auto rounded-lg bg-white p-1 shadow-sm">
        {adminTabs.map((tab) => (
          <button
            key={tab}
            id={`admin-tab-${tab}`}
            type="button"
            role="tab"
            aria-selected={tab === active}
            aria-controls="admin-panel"
            tabIndex={tab === active ? 0 : -1}
            onClick={() => selectTab(tab)}
            onKeyDown={handleTabKey}
            className="min-h-[44px] shrink-0 whitespace-nowrap rounded-md px-3 text-sm font-medium text-ink/70 aria-selected:bg-page aria-selected:text-ink aria-selected:shadow-sm"
          >
            {labels[tab]}
          </button>
        ))}
      </div>
      <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${active}`} tabIndex={0}>
        {tabPanel(active)}
      </div>
    </div>
  );
}
