import { type FormEvent, type ReactElement, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { validationFields } from '../../api/validationFields';
import { errorText, getT, subjectText, useT } from '../../i18n';
import { useEventsStore } from '../../stores/eventsStore';
import type { CreateEventRequest, EventLevelName } from '../../types/api';
import { isHttpsRegistrationUrl, MAX_REGISTRATION_URL } from '../../validation/registrationUrl';
import { formatDate } from '../format';
import {
  CheckboxField,
  FormAlert,
  FormField,
  SelectField,
  SubmitButton,
  TextAreaField,
} from '../components/FormField';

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

/** What the form holds; the announcement fields (BE-32) are optional and empty by default. */
interface EventFormValues {
  title: string;
  date: string;
  level: EventLevelName;
  subject: string;
  description: string;
  registrationUrl: string;
  registrationDeadline: string;
  showInAnnouncements: boolean;
}

type EventField = keyof EventFormValues;
type TextField = Exclude<EventField, 'level' | 'showInAnnouncements'>;
type FieldErrors = Partial<Record<EventField, string>>;

const MAX_DESCRIPTION = 2000;

const fieldOrder: EventField[] = [
  'title',
  'date',
  'level',
  'subject',
  'description',
  'registrationUrl',
  'registrationDeadline',
  'showInAnnouncements',
];
const emptyValues: EventFormValues = {
  title: '',
  date: '',
  level: 'school',
  subject: '',
  description: '',
  registrationUrl: '',
  registrationDeadline: '',
  showInAnnouncements: false,
};

const fieldId = (field: EventField): string => `event-${field}`;

function isEventField(name: string): name is EventField {
  return fieldOrder.some((field) => field === name);
}

function validate(values: EventFormValues): FieldErrors {
  const t = getT();
  const errors: FieldErrors = {};
  if (values.title.trim() === '') errors.title = t.form.required;
  if (values.date === '') errors.date = t.form.required;
  if (values.subject.trim() === '') errors.subject = t.form.required;
  const url = values.registrationUrl.trim();
  if (url !== '' && !isHttpsRegistrationUrl(url)) errors.registrationUrl = t.organization.registrationUrlInvalid;
  return errors;
}

/**
 * The POST /events body. Empty optional fields are left out, and showInAnnouncements is sent only
 * when the box is ticked, so a form with only the four old fields sends the same body as before.
 * A description or a link without the box is saved but not announced.
 */
function toRequest(values: EventFormValues): CreateEventRequest {
  const body: CreateEventRequest = {
    title: values.title.trim(),
    date: values.date,
    level: values.level,
    subject: values.subject.trim(),
  };
  const description = values.description.trim();
  if (description !== '') body.description = description;
  const registrationUrl = values.registrationUrl.trim();
  if (registrationUrl !== '') body.registrationUrl = registrationUrl;
  if (values.registrationDeadline !== '') body.registrationDeadline = values.registrationDeadline;
  if (values.showInAnnouncements) body.showInAnnouncements = true;
  return body;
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
  const [values, setValues] = useState<EventFormValues>(emptyValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);

  function setText(field: TextField) {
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
      await createEvent(toRequest(values));
      // Clears the announcement fields and unticks the box, so the next event is not announced by accident.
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
      <fieldset className="space-y-4 border-t border-ink/10 pt-4">
        <legend className="text-sm font-semibold text-ink">{t.organization.announcementLegend}</legend>
        <TextAreaField
          id={fieldId('description')}
          label={t.organization.eventDescription}
          error={fieldErrors.description}
          value={values.description}
          onChange={setText('description')}
          maxLength={MAX_DESCRIPTION}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id={fieldId('registrationUrl')}
            label={t.organization.registrationUrl}
            hint={t.organization.registrationUrlHint}
            error={fieldErrors.registrationUrl}
            value={values.registrationUrl}
            onChange={setText('registrationUrl')}
            type="url"
            inputMode="url"
            maxLength={MAX_REGISTRATION_URL}
          />
          <FormField
            id={fieldId('registrationDeadline')}
            label={t.organization.registrationDeadline}
            error={fieldErrors.registrationDeadline}
            value={values.registrationDeadline}
            onChange={setText('registrationDeadline')}
            type="date"
          />
        </div>
        <CheckboxField
          id={fieldId('showInAnnouncements')}
          label={t.organization.showInAnnouncements}
          error={fieldErrors.showInAnnouncements}
          checked={values.showInAnnouncements}
          onChange={(event) => {
            const { checked } = event.target;
            setValues((current) => ({ ...current, showInAnnouncements: checked }));
          }}
        />
      </fieldset>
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
