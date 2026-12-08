import { BuildingComplex, GraduationCap, type LucideIcon, ShieldCheck } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../i18n';
import { homePathFor } from '../../routing/loginTarget';
import { useSessionStore } from '../../stores/sessionStore';
import { FactOfWeek } from '../containers/FactOfWeek';
import { FaqSection } from '../components/FaqSection';
import { HeroIllustration } from '../components/HeroIllustration';
import { UpcomingEventsContainer } from '../containers/UpcomingEventsContainer';
import { VerifiedOrganizationsContainer } from '../containers/VerifiedOrganizationsContainer';

/** Decorative icons of the "How it works" steps: organization, student, university check. */
const stepIcons: readonly LucideIcon[] = [BuildingComplex, GraduationCap, ShieldCheck];

export function HomePage(): ReactElement {
  const t = useT();
  // null for a guest and while the session is still loading: the guest buttons are shown then.
  const role = useSessionStore((state) => state.user?.role ?? null);
  return (
    <div className="space-y-16">
      <section className="grid items-center gap-10 py-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-ink sm:text-5xl">{t.home.title}</h1>
          <p className="max-w-2xl text-lg text-ink/70">{t.home.subtitle}</p>
          <div className="flex flex-wrap gap-3">
            {role !== null ? (
              <Link
                to={homePathFor(role)}
                className="rounded-lg bg-primary px-6 py-3 font-medium text-white hover:bg-primary-dark"
              >
                {t.nav.cabinet[role]}
              </Link>
            ) : (
              <Link
                to="/register"
                className="rounded-lg bg-primary px-6 py-3 font-medium text-white hover:bg-primary-dark"
              >
                {t.home.register}
              </Link>
            )}
            <a
              href="#how-it-works"
              className="rounded-lg border border-primary px-6 py-3 font-medium text-primary hover:bg-primary/5"
            >
              {t.home.verify}
            </a>
            {role === null && (
              <Link
                to="/register/organization"
                className="rounded-lg border border-primary px-6 py-3 font-medium text-primary hover:bg-primary/5"
              >
                {t.home.registerOrganization}
              </Link>
            )}
          </div>
        </div>
        <HeroIllustration />
      </section>

      <UpcomingEventsContainer />

      <section aria-labelledby="audience-title" className="space-y-6">
        <h2 id="audience-title" className="text-2xl font-semibold text-ink">
          {t.home.audienceTitle}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {t.home.audience.map((item) => (
            <li key={item.title} className="rounded-xl bg-white p-6 shadow-sm">
              <h3 className="mb-2 font-semibold text-ink">{item.title}</h3>
              <p className="text-sm text-ink/70">{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-6 space-y-6">
        <h2 id="how-title" className="text-2xl font-semibold text-ink">
          {t.home.howTitle}
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {t.home.steps.map((step, index) => {
            const Icon = stepIcons[index] ?? ShieldCheck;
            return (
              <li key={step.title} className="rounded-xl bg-white p-6 shadow-sm">
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">
                    {index + 1}
                  </span>
                  <Icon aria-hidden="true" className="size-6 text-primary" strokeWidth={1.75} />
                </div>
                <h3 className="mb-2 font-semibold text-ink">{step.title}</h3>
                <p className="text-sm text-ink/70">{step.text}</p>
              </li>
            );
          })}
        </ol>
      </section>

      <VerifiedOrganizationsContainer />

      <FactOfWeek />

      <FaqSection />
    </div>
  );
}
