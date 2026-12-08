import type { ReactElement } from 'react';
import { useT } from '../../i18n';

/** "Frequently asked questions" on the home page (FE-27): native details/summary, no script state. */
export function FaqSection(): ReactElement {
  const t = useT();
  return (
    <section aria-labelledby="faq-title" className="space-y-6">
      <h2 id="faq-title" className="text-2xl font-semibold text-ink">
        {t.home.faqTitle}
      </h2>
      <div className="space-y-3">
        {t.home.faq.map((item) => (
          <details key={item.question} className="group rounded-xl bg-white shadow-sm">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-xl px-5 py-3 font-medium text-ink hover:text-primary [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 break-words">{item.question}</span>
              <span aria-hidden="true" className="shrink-0 text-xl leading-none text-primary group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="px-5 pb-4 text-sm text-ink/70">{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
