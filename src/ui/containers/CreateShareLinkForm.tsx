import { type FormEvent, type ReactElement, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { errorText, useT } from '../../i18n';
import { useShareLinksStore } from '../../stores/shareLinksStore';
import type { ShareLinkCreatedResponse, StudentAward } from '../../types/api';
import { CheckboxField, FormAlert, FormField, SubmitButton } from '../components/FormField';
import { awardTitle, formatDate } from '../format';

const DEFAULT_DAYS = '30';
const MAX_DAYS = 365;

/** Whole number of days 1–365, or undefined when the text is not one. */
function parseDays(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return undefined;
  const days = Number(trimmed);
  return days >= 1 && days <= MAX_DAYS ? days : undefined;
}

interface CreateShareLinkFormProps {
  awards: StudentAward[];
  onCreated: (created: ShareLinkCreatedResponse) => void;
}

/** Choice of own awards and the term of a new share link (FR-13, FR-14). */
export function CreateShareLinkForm({ awards, onCreated }: CreateShareLinkFormProps): ReactElement {
  const t = useT();
  const create = useShareLinksStore((state) => state.create);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [awardsError, setAwardsError] = useState<string | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);

  function toggle(id: string): void {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (inFlight.current) return;

    // Only awards that are still on the screen and not revoked.
    const awardIds = awards
      .filter((award) => award.status !== 'revoked' && selected.has(award.id))
      .map((award) => award.id);
    const expiresInDays = parseDays(days);
    setAwardsError(awardIds.length === 0 ? t.share.selectOne : null);
    setDaysError(expiresInDays === undefined ? t.share.daysInvalid : null);
    setFormError(null);
    if (awardIds.length === 0) {
      const first = awards.find((award) => award.status !== 'revoked');
      if (first !== undefined) document.getElementById(`share-award-${first.id}`)?.focus();
      return;
    }
    if (expiresInDays === undefined) {
      document.getElementById('share-days')?.focus();
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      const created = await create({ awardIds, expiresInDays });
      setSelected(new Set());
      setDays(DEFAULT_DAYS);
      onCreated(created);
    } catch (error) {
      setFormError(errorText(error instanceof ApiError ? error.code : 'UNKNOWN'));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      aria-label={t.share.create}
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-4 rounded-xl bg-white p-5 shadow-sm"
    >
      <fieldset aria-describedby={awardsError ? 'share-awards-error' : undefined} className="space-y-1">
        <legend className="mb-2 text-sm font-medium text-ink">{t.share.awardsLegend}</legend>
        {awards.map((award) => {
          const revoked = award.status === 'revoked';
          const label = t.share.awardOption(awardTitle(award), award.event.title, formatDate(award.event.date));
          return (
            <CheckboxField
              key={award.id}
              id={`share-award-${award.id}`}
              label={revoked ? `${label} (${t.share.awardRevoked})` : label}
              checked={!revoked && selected.has(award.id)}
              disabled={revoked || submitting}
              onChange={() => toggle(award.id)}
            />
          );
        })}
        {awardsError && (
          <p id="share-awards-error" className="text-sm text-red-700">
            {awardsError}
          </p>
        )}
      </fieldset>
      <FormField
        id="share-days"
        label={t.share.days}
        hint={t.share.daysHint}
        error={daysError}
        value={days}
        onChange={(event) => setDays(event.target.value)}
        inputMode="numeric"
        maxLength={3}
        required
      />
      <FormAlert message={formError} />
      <SubmitButton busy={submitting}>{submitting ? t.form.submitting : t.share.create}</SubmitButton>
    </form>
  );
}
