import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../i18n';
import type { Language } from '../../stores/languageStore';
import { LanguageSwitcher } from './LanguageSwitcher';

interface FooterProps {
  language: Language;
  onLanguageChange: (language: Language) => void;
}

/** Footer of every page (FE-26): about, privacy link, language switch, © and the course-project note. */
export function Footer({ language, onLanguageChange }: FooterProps): ReactElement {
  const t = useT();
  return (
    <footer className="border-t border-ink/10 bg-white print:hidden">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 text-sm text-ink/70 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2 sm:max-w-xl">
          <p>{t.footer.about}</p>
          <p className="font-medium text-ink">{t.footer.educational}</p>
          <p>{t.footer.copyright}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link
            to="/privacy"
            className="inline-flex min-h-11 items-center font-medium text-primary underline hover:text-primary-dark"
          >
            {t.footer.privacy}
          </Link>
          <LanguageSwitcher language={language} onChange={onLanguageChange} />
        </div>
      </div>
    </footer>
  );
}
