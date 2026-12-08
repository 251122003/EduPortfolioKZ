import type { ReactElement, ReactNode } from 'react';
import { Outlet } from 'react-router-dom';

interface LayoutProps {
  header: ReactNode;
  footer: ReactNode;
}

export function Layout({ header, footer }: LayoutProps): ReactElement {
  return (
    <div className="flex min-h-svh flex-col">
      {header}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <Outlet />
      </main>
      {footer}
    </div>
  );
}
