import {
  BookOpen,
  FlaskConical,
  Globe,
  GraduationCap,
  type LucideIcon,
  MapPin,
  School,
  ScrollText,
} from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { getCurrentFact } from '../../api/facts';
import { useT } from '../../i18n';
import { useLanguageStore } from '../../stores/languageStore';
import type { FactThemeName, PublicFact } from '../../types/api';

const themeIcons: Record<FactThemeName, LucideIcon> = {
  history: ScrollText,
  science: FlaskConical,
  world: Globe,
  kazakhstan: MapPin,
  school: School,
  university: GraduationCap,
  books: BookOpen,
};

/**
 * BE-34: "Did you know?" block on the home page with the fact of the current week.
 * Shows nothing while loading, when there is no active fact (204) or when the request fails:
 * the block is optional and must never break the home page.
 */
export function FactOfWeek(): ReactElement | null {
  const t = useT();
  const language = useLanguageStore((state) => state.language);
  const [fact, setFact] = useState<PublicFact | null>(null);

  useEffect(() => {
    let active = true;
    getCurrentFact().then(
      (current) => {
        if (active) setFact(current ?? null);
      },
      () => {
        if (active) setFact(null);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (fact === null) return null;
  const Icon = themeIcons[fact.theme];
  return (
    <section aria-labelledby="fact-of-week-title" className="overflow-hidden rounded-xl bg-white shadow-sm sm:flex">
      <div className="flex items-center gap-3 bg-linear-to-br from-primary to-primary-dark p-6 text-white sm:w-48 sm:shrink-0 sm:flex-col sm:justify-center sm:text-center">
        <Icon aria-hidden="true" className="size-12" strokeWidth={1.5} />
        <p className="font-medium">
          <span className="sr-only">{t.facts.themeLabel}: </span>
          {t.facts.themes[fact.theme]}
        </p>
      </div>
      <div className="space-y-3 p-6">
        <h2 id="fact-of-week-title" className="text-2xl font-semibold text-ink">
          {t.facts.title}
        </h2>
        <p className="text-lg text-ink">{language === 'kk' ? fact.textKk : fact.textRu}</p>
        <p className="text-sm text-ink/70">
          {t.facts.source}{' '}
          <a
            href={fact.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline hover:text-primary-dark"
          >
            {fact.sourceName}
            <span className="sr-only"> {t.facts.newTab}</span>
          </a>
        </p>
      </div>
    </section>
  );
}
