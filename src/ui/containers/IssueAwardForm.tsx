import { type FormEvent, type ReactElement, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { validationFields } from '../../api/validationFields';
import { errorText, getT, useT } from '../../i18n';
import { useEventsStore } from '../../stores/eventsStore';
import { useOrganizationStore } from '../../stores/organizationStore';
import type { AwardTypeName, OrganizationEvent } from '../../types/api';
import { checkIin, type IinCheck, normalizeIin } from '../../validation/iin';
import { formatDate } from '../format';
import { FormAlert, FormField, SelectField, SubmitButton } from '../components/FormField';

interface AwardValues {
  eventId: string;
  iin: string;
  fullName: string;
  phone: string;
  type: AwardTypeName;
  /** Text of the input; empty means "no place". */
  place: string;
  documentNumber: string;
}

type AwardField = keyof AwardValues;
type FieldErrors = Partial<Record<AwardField, string>>;

const fieldOrder: AwardField[] = ['eventId', 'iin', 'fullName', 'phone', 'type', 'place', 'documentNumber'];

const emptyValues: Omit<AwardValues, 'eventId'> = {
  iin: '',
  fullName: '',
  phone: '',
  type: 'diploma',
  place: '',
  documentNumber: '',
};

const awardTypes: readonly AwardTypeName[] = ['diploma', 'certificate'];
function typeOptions(): { value: AwardTypeName; label: string }[] {
  const t = getT();
  return awardTypes.map((type) => ({ value: type, label: t.awards.type[type] }));
}

function iinErrors(): Record<Exclude<IinCheck, 'ok'>, string> {
  const t = getT();
  return {
    format: t.register.iinInvalid,
    invalid: t.register.iinNotExist,
  };
}

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function fixedErrorText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
    NOT_FOUND: t.organization.eventNotFound,
  };
}

// The SMALLINT column of the server: 1 to 32767.
const MAX_PLACE = 32767;

const fieldId = (field: AwardField): string => `award-${field}`;

/** Field of the form for a path in a 422 message; the URL param `id` is the event. */
function formFieldOf(name: string): AwardField | null {
  if (name === 'id') return 'eventId';
  return fieldOrder.find((field) => field === name) ?? null;
}

/** null when the place is empty, a number when valid, undefined when invalid. */
function parsePlace(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const place = Number(trimmed);
  return place >= 1 && place <= MAX_PLACE ? place : undefined;
}

function validate(values: AwardValues): FieldErrors {
  const t = getT();
  const errors: FieldErrors = {};
  if (values.eventId === '') errors.eventId = t.form.required;
  const iinCheck = checkIin(values.iin);
  if (iinCheck !== 'ok') errors.iin = iinErrors()[iinCheck];
  if (values.fullName.trim() === '') errors.fullName = t.form.required;
  const phoneDigits = values.phone.replace(/\D/g, '').length;
  if (phoneDigits !== 10 && phoneDigits !== 11) errors.phone = t.organization.phoneInvalid;
  if (parsePlace(values.place) === undefined) errors.place = t.organization.issuePlaceInvalid;
  if (values.documentNumber.trim() === '') errors.documentNumber = t.form.required;
  return errors;
}

function focusFirst(errors: FieldErrors): boolean {
  const first = fieldOrder.find((field) => errors[field] !== undefined);
  if (first === undefined) return false;
  document.getElementById(fieldId(first))?.focus();
  return true;
}

/** Field errors from a failed request, or null when the error belongs to the whole form. */
function serverFieldErrors(error: unknown): FieldErrors | null {
  const t = getT();
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'AWARD_EXISTS') return { documentNumber: errorText('AWARD_EXISTS') };
  if (error.code !== 'VALIDATION_ERROR') return null;
  const errors: FieldErrors = {};
  for (const name of validationFields(error.message)) {
    const field = formFieldOf(name);
    if (field !== null) errors[field] = t.organization.fieldInvalid;
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

/** "Issue an award" (UC-2): needs the events loaded by EventsContainer. */
export function IssueAwardForm(): ReactElement | null {
  const t = useT();
  const events = useEventsStore((state) => state.events);
  const eventsError = useEventsStore((state) => state.error);

  // The events section shows the load error itself.
  if (eventsError !== null) return null;

  if (events === null) {
    return (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  }

  if (events.length === 0) {
    return (
      <p role="status" className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-ink">
        {t.organization.issueNoEvents}
      </p>
    );
  }

  return <AwardForm events={events} />;
}

function AwardForm({ events }: { events: OrganizationEvent[] }): ReactElement {
  const t = useT();
  const issueAward = useOrganizationStore((state) => state.issueAward);
  const [values, setValues] = useState<AwardValues>({ eventId: events[0].id, ...emptyValues });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);

  // The chosen event may be gone after a reload of the list: fall back to the newest one.
  const eventId = events.some((event) => event.id === values.eventId) ? values.eventId : events[0].id;
  const eventOptions = events.map((event) => ({
    value: event.id,
    label: `${event.title} (${formatDate(event.date)})`,
  }));

  function setText(field: Exclude<AwardField, 'type' | 'eventId'>) {
    return (event: { target: { value: string } }): void => {
      setValues((current) => ({ ...current, [field]: event.target.value }));
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (inFlight.current) return;

    const current = { ...values, eventId };
    const errors = validate(current);
    setFieldErrors(errors);
    setFormError(null);
    setSuccess(false);
    if (focusFirst(errors)) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      await issueAward(eventId, {
        iin: normalizeIin(current.iin),
        fullName: current.fullName.trim(),
        phone: current.phone.trim(),
        type: current.type,
        place: parsePlace(current.place) ?? null,
        documentNumber: current.documentNumber.trim(),
      });
      // Keep the event: an organization usually issues several awards in a row.
      setValues({ eventId, ...emptyValues });
      setSuccess(true);
      document.getElementById(fieldId('iin'))?.focus();
    } catch (error) {
      const fields = serverFieldErrors(error);
      if (fields !== null) {
        setFieldErrors(fields);
        focusFirst(fields);
      } else {
        const code = error instanceof ApiError ? error.code : 'UNKNOWN';
        setFormError(fixedErrorText()[code] ?? errorText(code));
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      aria-label={t.organization.issueTitle}
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-4 rounded-xl bg-white p-4 shadow-sm sm:p-6"
    >
      <SelectField
        id={fieldId('eventId')}
        label={t.organization.issueEvent}
        error={fieldErrors.eventId}
        options={eventOptions}
        value={eventId}
        onChange={(event) => {
          const selected = event.target.value;
          setValues((current) => ({ ...current, eventId: selected }));
        }}
        required
      />
      <FormField
        id={fieldId('iin')}
        label={t.organization.issueIin}
        hint={t.organization.issueIinHint}
        error={fieldErrors.iin}
        value={values.iin}
        onChange={setText('iin')}
        inputMode="numeric"
        maxLength={14}
        autoComplete="off"
        required
      />
      <FormField
        id={fieldId('fullName')}
        label={t.organization.issueFullName}
        hint={t.organization.issueFullNameHint}
        error={fieldErrors.fullName}
        value={values.fullName}
        onChange={setText('fullName')}
        maxLength={255}
        autoComplete="off"
        required
      />
      <FormField
        id={fieldId('phone')}
        label={t.organization.issuePhone}
        hint={t.organization.issuePhoneHint}
        error={fieldErrors.phone}
        value={values.phone}
        onChange={setText('phone')}
        type="tel"
        autoComplete="off"
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id={fieldId('type')}
          label={t.organization.issueType}
          error={fieldErrors.type}
          options={typeOptions()}
          value={values.type}
          onChange={(event) => {
            const type = awardTypes.find((item) => item === event.target.value) ?? 'diploma';
            setValues((current) => ({ ...current, type }));
          }}
          required
        />
        <FormField
          id={fieldId('place')}
          label={t.organization.issuePlace}
          hint={t.organization.issuePlaceHint}
          error={fieldErrors.place}
          value={values.place}
          onChange={setText('place')}
          inputMode="numeric"
          maxLength={5}
        />
      </div>
      <FormField
        id={fieldId('documentNumber')}
        label={t.organization.issueDocumentNumber}
        error={fieldErrors.documentNumber}
        value={values.documentNumber}
        onChange={setText('documentNumber')}
        maxLength={100}
        autoComplete="off"
        required
      />
      <FormAlert message={formError} />
      {success && (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {t.organization.issued}
        </p>
      )}
      <SubmitButton busy={submitting}>{t.organization.issueSubmit}</SubmitButton>
    </form>
  );
}
