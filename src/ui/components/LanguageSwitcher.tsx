import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import type { Language } from '../../stores/languageStore';

interface LanguageSwitcherProps {
  language: Language;
  onChange: (language: Language) => void;
}

const languages: readonly Language[] = ['kk', 'ru'];

export function LanguageSwitcher({ language, onChange }: LanguageSwitcherProps): ReactElement {
  const t = useT();
  return (
    <div role="group" aria-label={t.nav.language} className="flex overflow-hidden rounded-lg border border-primary">
      {languages.map((item) => {
        const active = item === language;
        return (
          <button
            key={item}
            type="button"
            lang={item}
            aria-pressed={active}
            onClick={() => onChange(item)}
            className={`min-h-11 min-w-11 px-3 text-sm font-medium ${
              active ? 'bg-primary text-white' : 'bg-white text-primary hover:bg-primary/5'
            }`}
          >
            {t.languages[item]}
          </button>
        );
      })}
    </div>
  );
}
