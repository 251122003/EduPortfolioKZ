import type { ReactElement } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { homePathFor } from '../../routing/loginTarget';
import { useSessionStore } from '../../stores/sessionStore';
import type { UserRoleName } from '../../types/api';

interface RequireRoleProps {
  role: UserRoleName;
}

/**
 * Lets only users with `role` through; others go to their own role's page.
 * Used inside RequireAuth, so the session is already checked and the user is signed in.
 */
export function RequireRole({ role }: RequireRoleProps): ReactElement {
  const user = useSessionStore((state) => state.user);

  if (user === null) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={homePathFor(user.role)} replace />;
  return <Outlet />;
}
