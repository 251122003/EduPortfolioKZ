import type { OrgStatusName } from './admin-organizations.types.js';

// §9.2: the only organization status changes an admin may make (BE-09, BE-22).
// Registration (new -> pending) is not here: it is POST /organizations (BE-21).
// Record<OrgStatusName, ...> makes typecheck fail if a status is added without a row.
export const organizationStatusTransitions: Readonly<
  Record<OrgStatusName, readonly OrgStatusName[]>
> = {
  pending: ['verified', 'rejected'],
  verified: ['suspended'],
  suspended: ['verified'],
  rejected: [],
};

/** True when §9.2 allows `from` -> `to`. The same status is never allowed. */
export function canChangeOrganizationStatus(from: OrgStatusName, to: OrgStatusName): boolean {
  return organizationStatusTransitions[from].includes(to);
}
