import { type FormEvent, type ReactElement, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { validationFields } from '../../api/validationFields';
import { errorText, getT, useT } from '../../i18n';
import { useEventsStore } from '../../stores/eventsStore';
import { useOrganizationStore } from '../../stores/organizationStore';
import type { OrganizationAward, UpdateAwardRequest } from '../../types/api';
import { parsePlace } from '../../validation/place';
import { FormAlert, FormField } from '../components/FormField';

interface EditValues {
  /** Text of the input; empty means "no place". */
  place: string;
  documentNumber: string;
  eventTitle: string;
}

type EditField = keyof EditValues;
type FieldErrors = Partial<Record<EditField, string>>;

const fieldOrder: EditField[] = ['place', 'documentNumber', 'eventTitle'];

// Limits of the server (updateAwardSchema).
const MAX_DOCUMENT_NUMBER = 100;
const MAX_EVENT_TITLE = 255;

const fieldId = (field: EditField): string => `edit-award-${field}`;

/** Errors after which the award on the screen is out of date: the list is loaded again. */
export type GoneCode = 'AWARD_REVOKED' | 'NOT_FOUND';

function isGoneCode(code: string): code is GoneCode {
  return code === 'AWARD_REVOKED' || code === 'NOT_FOUND';
}

function isEditField(name: string): name is EditField {
  return fieldOrder.some((field) => field === name);
}

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function fixedErrorText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
  };
}

function textError(text: string, max: number): string | undefined {
  const t = getT();
  const trimmed = text.trim();
  if (trimmed === '') return t.form.required;
  if (trimmed.length > max) return t.organization.tooLong(max);
  return undefined;
}

function validate(values: EditValues): FieldErrors {
  const t = getT();
  const errors: FieldErrors = {};
  if (parsePlace(values.place) === undefined) errors.place = t.organization.issuePlaceInvalid;
  const documentNumber = textError(values.documentNumber, MAX_DOCUMENT_NUMBER);
  if (documentNumber !== undefined) errors.documentNumber = documentNumber;
  const eventTitle = textError(values.eventTitle, MAX_EVENT_TITLE);
  if (eventTitle !== undefined) errors.eventTitle = eventTitle;
  return errors;
}

function focusFirst(errors: FieldErrors): boolean {
  const first = fieldOrder.find((field) => errors[field] !== undefined);
  if (first === undefined) return false;
  document.getElementById(fieldId(first))?.focus();
  return true;
}

/** Only the fields that differ from the award; values are already checked. */
function changedFields(award: OrganizationAward, values: EditValues): UpdateAwardRequest {
  const body: UpdateAwardRequest = {};
  const place = parsePlace(values.place) ?? null;
  if (place !== award.place) body.place = place;
  const documentNumber = values.documentNumber.trim();
  if (documentNumber !== award.documentNumber) body.documentNumber = documentNumber;
  const eventTitle = values.eventTitle.trim();
  if (eventTitle !== award.event.title) body.eventTitle = eventTitle;
  return body;
}

/** Field errors from a failed request, or null when the error belongs to the whole form. */
function serverFieldErrors(error: ApiError): FieldErrors | null {
  const t = getT();
  if (error.code === 'AWARD_EXISTS') return { documentNumber: errorText('AWARD_EXISTS') };
  if (error.code !== 'VALIDATION_ERROR') return null;
  const errors: FieldErrors = {};
  for (const name of validationFields(error.message)) {
    if (isEditField(name)) errors[name] = t.organization.fieldInvalid;
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

interface EditAwardFormProps {
  award: OrganizationAward;
  /** The form is done: saved or nothing changed; `notice` is the text to show on the card. */
  onDone: (notice: string) => void;
  onCancel: () => void;
  /** The award was revoked or is gone (409 AWARD_REVOKED, 404 NOT_FOUND). */
  onGone: (code: GoneCode) => void;
}

/** Minor edit of an own award (UC-4 A1, FR-5): place, document number, event title. */
export function EditAwardForm({ award, onDone, onCancel, onGone }: EditAwardFormProps): ReactElement {
  const t = useT();
  const updateAward = useOrganizationStore((state) => state.updateAward);
  const [values, setValues] = useState<EditValues>({
    place: award.place === null ? '' : String(award.place),
    documentNumber: award.documentNumber,
    eventTitle: award.event.title,
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);

  function setText(field: EditField) {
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
    if (focusFirst(errors)) return;

    const body = changedFields(award, values);
    if (Object.keys(body).length === 0) {
      onDone(t.organization.editNoChanges);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      await updateAward(award.id, body);
      // The server moved the award to a new event: the events list and the award form need it.
      if (body.eventTitle !== undefined) void useEventsStore.getState().loadEvents();
      onDone(t.organization.edited);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'UNKNOWN';
      if (isGoneCode(code)) {
        onGone(code);
        return;
      }
      const fields = error instanceof ApiError ? serverFieldErrors(error) : null;
      if (fields !== null) {
        setFieldErrors(fields);
        focusFirst(fields);
      } else {
        setFormError(fixedErrorText()[code] ?? errorText(code));
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form noValidate aria-label={t.organization.editTitle} onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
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
      <FormField
        id={fieldId('documentNumber')}
        label={t.organization.issueDocumentNumber}
        error={fieldErrors.documentNumber}
        value={values.documentNumber}
        onChange={setText('documentNumber')}
        maxLength={MAX_DOCUMENT_NUMBER}
        autoComplete="off"
        required
      />
      <FormField
        id={fieldId('eventTitle')}
        label={t.organization.editEventTitle}
        error={fieldErrors.eventTitle}
        value={values.eventTitle}
        onChange={setText('eventTitle')}
        maxLength={MAX_EVENT_TITLE}
        required
      />
      <FormAlert message={formError} />
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting || undefined}
          className="min-h-11 w-full rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {submitting ? t.organization.editSaving : t.organization.editSave}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="min-h-11 w-full rounded-lg border border-ink/20 px-5 py-2 font-medium text-ink hover:bg-ink/5 disabled:opacity-50"
        >
          {t.organization.editCancel}
        </button>
      </div>
    </form>
  );
}
