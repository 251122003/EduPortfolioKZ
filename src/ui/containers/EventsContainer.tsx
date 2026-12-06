import { type FormEvent, type ReactElement, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { validationFields } from '../../api/validationFields';
import { errorText, getT, subjectText, useT } from '../../i18n';
import { useEventsStore } from '../../stores/eventsStore';
import type { CreateEventRequest, EventLevelName } from '../../types/api';
import { formatDate } from '../format';
import { FormAlert, FormField, SelectField, SubmitButton } from '../components/FormField';

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function noRetryText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
  };
}

const levels: readonly EventLevelName[] = ['school', 'district', 'regional', 'national', 'international'];
function levelOptions(): { value: EventLevelName; label: string }[] {
  const t = getT();
  return levels.map((level) => ({ value: level, label: t.awards.levels[level] }));
}

type EventField = keyof CreateEventRequest;
type FieldErrors = Partial<Record<EventField, string>>;

const fieldOrder: EventField[] = ['title', 'date', 'level', 'subject'];
const emptyValues: CreateEventRequest = { title: '', date: '', level: 'school', subject: '' };

const fieldId = (field: EventField): string => `event-${field}`;

function isEventField(name: string): name is EventField {
  return fieldOrder.some((field) => field === name);
}

function validate(values: CreateEventRequest): FieldErrors {
  const t = getT();
  const errors: FieldErrors = {};
  if (values.title.trim() === '') errors.title = t.form.required;
  if (values.date === '') errors.date = t.form.required;
  if (values.subject.trim() === '') errors.subject = t.form.required;
  return errors;
}

function focusFirst(errors: FieldErrors): boolean {
  const first = fieldOrder.find((field) => errors[field] !== undefined);
  if (first === undefined) return false;
  document.getElementById(fieldId(first))?.focus();
  return true;
}

/** Events of the organization: the list (loading, error, empty) and the "create event" form. */
export function EventsContainer(): ReactElement {
  const loadEvents = useEventsStore((state) => state.loadEvents);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  return (
    <div className="space-y-6">
      <EventsList />
      <CreateEventForm />
    </div>
  );
}

function EventsList(): ReactElement {
  const t = useT();
  const events = useEventsStore((state) => state.events);
  const loading = useEventsStore((state) => state.loading);
  const error = useEventsStore((state) => state.error);
  const loadEvents = useEventsStore((state) => state.loadEvents);

  const fixedText = error === null ? undefined : noRetryText()[error];
  if (fixedText !== undefined) {
    return (
      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
        {fixedText}
      </p>
    );
  }

  if (error !== null) {
    return (
      <div className="space-y-3">
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {errorText(error)}
        </p>
        <button
          type="button"
          onClick={() => void loadEvents()}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  }

  if (events === null) {
    return (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  }

  if (events.length === 0) {
    return <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.organization.eventsEmpty}</p>;
  }

  return (
    <ul aria-label={t.organization.eventsListLabel} className="divide-y divide-ink/10 rounded-xl bg-white shadow-sm">
      {events.map((event) => (
        <li key={event.id} className="space-y-1 px-4 py-3">
          <p className="font-medium">{event.title}</p>
          <p className="text-sm text-ink/70">
            {formatDate(event.date)} · {t.awards.levels[event.level]} · {subjectText(event.subject)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function CreateEventForm(): ReactElement {
  const t = useT();
  const createEvent = useEventsStore((state) => state.createEvent);
  const [values, setValues] = useState<CreateEventRequest>(emptyValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);

  function setText(field: Exclude<EventField, 'level'>) {
    return (event: { target: { value: string } }): void => {
      setValues((current) => ({ ...current, [field]: event.target.value }));
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (inFlight.current) return;

    const errors = validate(values);
    setFieldErrors(errors);
    setFormError(null);
    setSuccess(false);
    if (focusFirst(errors)) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      await createEvent({
        title: values.title.trim(),
        date: values.date,
        level: values.level,
        subject: values.subject.trim(),
      });
      setValues(emptyValues);
      setSuccess(true);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'UNKNOWN';
      const fields =
        error instanceof ApiError && code === 'VALIDATION_ERROR' ? validationFields(error.message).filter(isEventField) : [];
      if (fields.length > 0) {
        const serverErrors: FieldErrors = {};
        for (const field of fields) serverErrors[field] = t.organization.fieldInvalid;
        setFieldErrors(serverErrors);
        focusFirst(serverErrors);
      } else {
        setFormError(noRetryText()[code] ?? errorText(code));
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      aria-labelledby="create-event-title"
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-4 rounded-xl bg-white p-4 shadow-sm sm:p-6"
    >
      <h3 id="create-event-title" className="text-lg font-semibold">
        {t.organization.createEventTitle}
      </h3>
      <FormField
        id={fieldId('title')}
        label={t.organization.eventTitle}
        error={fieldErrors.title}
        value={values.title}
        onChange={setText('title')}
        maxLength={255}
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id={fieldId('date')}
          label={t.organization.eventDate}
          error={fieldErrors.date}
          value={values.date}
          onChange={setText('date')}
          type="date"
          required
        />
        <SelectField
          id={fieldId('level')}
          label={t.organization.eventLevel}
          error={fieldErrors.level}
          options={levelOptions()}
          value={values.level}
          onChange={(event) => {
            const level = levels.find((item) => item === event.target.value) ?? 'school';
            setValues((current) => ({ ...current, level }));
          }}
          required
        />
      </div>
      <FormField
        id={fieldId('subject')}
        label={t.organization.eventSubject}
        hint={t.organization.eventSubjectHint}
        error={fieldErrors.subject}
        value={values.subject}
        onChange={setText('subject')}
        maxLength={100}
        required
      />
      <FormAlert message={formError} />
      {success && (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {t.organization.eventCreated}
        </p>
      )}
      <SubmitButton busy={submitting}>{t.organization.createEventSubmit}</SubmitButton>
    </form>
  );
}
