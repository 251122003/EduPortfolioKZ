import type { OrgStatusName } from './admin-organizations.types.js';
import { canChangeOrganizationStatus } from './organization-status-transitions.js';

const statuses: readonly OrgStatusName[] = ['pending', 'verified', 'rejected', 'suspended'];
const allowed = new Set([
  'pending->verified',
  'pending->rejected',
  'verified->suspended',
  'suspended->verified',
]);
const pairs = statuses.flatMap((from) => statuses.map((to) => [from, to] as const));

describe('canChangeOrganizationStatus', () => {
  it('allows exactly the four transitions of §9.2', () => {
    expect(pairs.filter(([from, to]) => canChangeOrganizationStatus(from, to))).toHaveLength(4);
  });

  it.each(pairs)('%s -> %s', (from, to) => {
    expect(canChangeOrganizationStatus(from, to)).toBe(allowed.has(`${from}->${to}`));
  });
});
