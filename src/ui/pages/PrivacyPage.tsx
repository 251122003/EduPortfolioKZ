import type { ReactElement } from 'react';
import { useT } from '../../i18n';
import { PageTitle } from '../components/PageTitle';

/** Public page /privacy (FE-26): what data the course project uses, why, and what a share link shows. */
export function PrivacyPage(): ReactElement {
  const t = useT();
  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <PageTitle>{t.pages.privacy}</PageTitle>
      <p className="text-ink/80">{t.privacy.intro}</p>
      {t.privacy.sections.map((section, index) => (
        <section key={section.title} aria-labelledby={`privacy-section-${index}`} className="space-y-2">
          <h2 id={`privacy-section-${index}`} className="text-lg font-semibold text-ink">
            {section.title}
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-ink/80">
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
