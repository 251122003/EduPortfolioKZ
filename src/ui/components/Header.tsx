import type { ReactElement } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { errorText, useT } from '../../i18n';
import type { Language } from '../../stores/languageStore';
import { LanguageSwitcher } from './LanguageSwitcher';

interface HeaderProps {
  isLoggedIn: boolean;
  /** "My profile" link: students only, other roles have no /me page. */
  showProfile: boolean;
  /** "Admin panel" link: admins only. */
  showAdmin: boolean;
  busy: boolean;
  /** Error code of a failed logout; null when there is nothing to show. */
  error: string | null;
  onLogout: () => void;
  language: Language;
  onLanguageChange: (language: Language) => void;
}

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  `text-sm font-medium hover:text-primary ${isActive ? 'text-primary' : 'text-ink/80'}`;

export function Header({
  isLoggedIn,
  showProfile,
  showAdmin,
  busy,
  error,
  onLogout,
  language,
  onLanguageChange,
}: HeaderProps): ReactElement {
  const t = useT();
  return (
    <header className="border-b border-ink/10 bg-white print:hidden">
      {/* Phones: logo and language on the first row, navigation on the second. From 640 px: one row. */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4">
        <Link to="/" className="text-lg font-bold text-primary">
          {t.appName}
        </Link>
        <div className="sm:order-last">
          <LanguageSwitcher language={language} onChange={onLanguageChange} />
        </div>
        <nav
          aria-label={t.nav.mainLabel}
          className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto sm:w-auto sm:gap-x-6"
        >
          <NavLink to="/" end className={navLinkClass}>
            {t.nav.home}
          </NavLink>
          {showProfile && (
            <NavLink to="/me" className={navLinkClass}>
              {t.nav.profile}
            </NavLink>
          )}
          {showAdmin && (
            <NavLink to="/admin" className={navLinkClass}>
              {t.nav.admin}
            </NavLink>
          )}
          {isLoggedIn ? (
            <button
              type="button"
              onClick={onLogout}
              disabled={busy}
              className="rounded-lg border border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-primary/5 disabled:opacity-50"
            >
              {t.nav.logout}
            </button>
          ) : (
            <Link
              to="/login"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
            >
              {t.nav.login}
            </Link>
          )}
        </nav>
      </div>
      {error !== null && (
        <p
          role="alert"
          className="mx-auto mb-4 max-w-5xl rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800"
        >
          {errorText(error)}
        </p>
      )}
    </header>
  );
}
