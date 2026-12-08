import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Globe,
  GraduationCap,
  type LucideIcon,
  MapPin,
  School,
  ScrollText,
} from 'lucide-react';
import { type KeyboardEvent, type ReactElement, useEffect, useState } from 'react';
import { getFacts } from '../../api/facts';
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

interface Rotation {
  facts: PublicFact[];
  index: number;
}

/** Every slide sits in the same grid cell, so the block is as tall as the longest fact and never jumps. */
const slideBase = '[grid-area:1/1] transition-opacity duration-300 motion-reduce:transition-none';

function slideClass(visible: boolean): string {
  return `${slideBase} ${visible ? 'opacity-100' : 'invisible opacity-0'}`;
}

const arrowClass =
  'inline-flex size-11 items-center justify-center rounded-full border border-ink/15 text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary';

/**
 * BE-34: "Did you know?" block on the home page. Starts with the fact of the current week;
 * arrows (and ← → keys while focus is inside the block) browse all active facts in a circle.
 * Shows nothing while loading, when there is no active fact or when the request fails:
 * the block is optional and must never break the home page.
 */
export function FactOfWeek(): ReactElement | null {
  const t = useT();
  const language = useLanguageStore((state) => state.language);
  const [rotation, setRotation] = useState<Rotation | null>(null);

  useEffect(() => {
    let active = true;
    getFacts().then(
      ({ facts, currentIndex }) => {
        if (!active) return;
        const index = currentIndex >= 0 && currentIndex < facts.length ? currentIndex : 0;
        setRotation(facts.length === 0 ? null : { facts, index });
      },
      () => {
        if (active) setRotation(null);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (rotation === null) return null;
  const { facts, index } = rotation;
  const total = facts.length;

  function move(step: number): void {
    setRotation((current) =>
      current === null ? null : { ...current, index: (current.index + step + total) % total },
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (total < 2) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      move(1);
    }
  }

  return (
    <section
      aria-labelledby="fact-of-week-title"
      onKeyDown={onKeyDown}
      className="overflow-hidden rounded-xl bg-white shadow-sm sm:flex"
    >
      <div className="grid bg-linear-to-br from-primary to-primary-dark p-6 text-white sm:w-48 sm:shrink-0">
        {facts.map((fact, i) => {
          const Icon = themeIcons[fact.theme];
          const visible = i === index;
          return (
            <div
              key={i}
              aria-hidden={!visible || undefined}
              className={`${slideClass(visible)} flex items-center gap-3 sm:flex-col sm:justify-center sm:text-center`}
            >
              <Icon aria-hidden="true" className="size-12" strokeWidth={1.5} />
              <p className="font-medium">
                <span className="sr-only">{t.facts.themeLabel}: </span>
                {t.facts.themes[fact.theme]}
              </p>
            </div>
          );
        })}
      </div>
      <div className="min-w-0 flex-1 space-y-3 p-6">
        <h2 id="fact-of-week-title" className="text-2xl font-semibold text-ink">
          {t.facts.title}
        </h2>
        <div className="grid">
          {facts.map((fact, i) => {
            const visible = i === index;
            return (
              <div
                key={i}
                aria-hidden={!visible || undefined}
                inert={!visible}
                data-testid={visible ? 'fact-current' : undefined}
                className={`${slideClass(visible)} space-y-3`}
              >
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
            );
          })}
        </div>
        {total > 1 && (
          <div className="flex items-center gap-3">
            <button type="button" aria-label={t.facts.prev} onClick={() => move(-1)} className={arrowClass}>
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <p aria-live="polite" className="min-w-16 text-center text-sm tabular-nums text-ink/70">
              {t.facts.counter(index + 1, total)}
            </p>
            <button type="button" aria-label={t.facts.next} onClick={() => move(1)} className={arrowClass}>
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
