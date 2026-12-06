import type { UserRoleName } from '../types/api';

/** Page a user opens after sign-in when there is no page to return to. */
export function homePathFor(role: UserRoleName): string {
  switch (role) {
    case 'student':
      return '/me';
    case 'organization':
      return '/org';
    case 'admin':
      return '/admin';
    default: {
      const unknownRole: never = role;
      return unknownRole;
    }
  }
}

/** Pages that only one role may open. */
const roleOnlyPaths: Record<string, UserRoleName> = {
  '/me': 'student',
  '/org': 'organization',
  '/admin': 'admin',
};

/** Reads `from`, the page RequireAuth sent the user away from. */
function fromPath(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('from' in state)) return null;
  return typeof state.from === 'string' ? state.from : null;
}

function isAllowed(role: UserRoleName, path: string): boolean {
  // Only same-origin paths: "//host" would leave the site.
  if (!path.startsWith('/') || path.startsWith('//') || path === '/login') return false;
  const owner = Object.hasOwn(roleOnlyPaths, path) ? roleOnlyPaths[path] : undefined;
  return owner === undefined || owner === role;
}

/** Where to go after sign-in: back to `from` when the role may open it, else the role's home. */
export function loginTargetFor(role: UserRoleName, state: unknown): string {
  const from = fromPath(state);
  return from !== null && isAllowed(role, from) ? from : homePathFor(role);
}
