import type { ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguageStore } from '../../stores/languageStore';
import { useSessionStore } from '../../stores/sessionStore';
import { Header } from '../components/Header';

export function HeaderContainer(): ReactElement {
  const user = useSessionStore((state) => state.user);
  const loading = useSessionStore((state) => state.loading);
  const error = useSessionStore((state) => state.error);
  const logout = useSessionStore((state) => state.logout);
  const language = useLanguageStore((state) => state.language);
  const setLanguage = useLanguageStore((state) => state.setLanguage);
  const navigate = useNavigate();

  const handleLogout = (): void => {
    void logout().then(() => {
      // A failed logout keeps the user signed in: stay on the page and show the error.
      if (useSessionStore.getState().user === null) navigate('/');
    });
  };

  const isLoggedIn = user !== null;
  // While signed in, the session error can only come from a failed logout.
  return (
    <Header
      isLoggedIn={isLoggedIn}
      showProfile={user?.role === 'student'}
      showAdmin={user?.role === 'admin'}
      busy={loading}
      error={isLoggedIn ? error : null}
      onLogout={handleLogout}
      language={language}
      onLanguageChange={setLanguage}
    />
  );
}
