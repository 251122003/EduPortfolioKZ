import { type FormEvent, type ReactElement, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { validationFields } from '../../api/validationFields';
import { errorText, getT, useT } from '../../i18n';
import { useChangeRequestsStore } from '../../stores/changeRequestsStore';
import type { ChangeRequestTypeName, CreateChangeRequestRequest, OrganizationAward } from '../../types/api';
import { checkIin, type IinCheck, normalizeIin } from '../../validation/iin';
import { isCompletePhone, toApiPhone } from '../../validation/phone';
import { FormAlert, FormField, SelectField, TextAreaField } from '../components/FormField';
import { PhoneField } from '../components/PhoneField';
import type { GoneCode } from './EditAwardForm';

interface RequestValues {
  type: ChangeRequestTypeName;
  reason: string;
  iin: string;
  fullName: string;
  phone: string;
}

type RequestField = keyof RequestValues;
type FieldErrors = Partial<Record<RequestField, string>>;

const fieldOrder: RequestField[] = ['type', 'reason', 'iin', 'fullName', 'phone'];

// Limits of the server (createChangeRequestSchema).
const MAX_REASON = 1000;
const MAX_FULL_NAME = 255;

const fieldId = (field: RequestField): string => `change-request-${field}`;

const emptyValues: RequestValues = { type: 'revoke', reason: '', iin: '', fullName: '', phone: '' };

function isGoneCode(code: string): code is GoneCode {
  return code === 'AWARD_REVOKED' || code === 'NOT_FOUND';
}

function isTypeName(value: string): value is ChangeRequestTypeName {
  return value === 'revoke' || value === 'change_iin';
}

function iinErrors(): Record<Exclude<IinCheck, 'ok'>, string> {
  const t = getT();
  return { format: t.register.iinInvalid, invalid: t.register.iinNotExist };
}

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function fixedErrorText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
  };
}

function validate(values: RequestValues): FieldErrors {
  const t = getT();
  const errors: FieldErrors = {};
  const reason = values.reason.trim();
  if (reason === '') errors.reason = t.form.required;
  else if (reason.length > MAX_REASON) errors.reason = t.organization.tooLong(MAX_REASON);
  if (values.type !== 'change_iin') return errors;

  const iinCheck = checkIin(values.iin);
  if (iinCheck !== 'ok') errors.iin = iinErrors()[iinCheck];
  const fullName = values.fullName.trim();
  if (fullName === '') errors.fullName = t.form.required;
  else if (fullName.length > MAX_FULL_NAME) errors.fullName = t.organization.tooLong(MAX_FULL_NAME);
  if (!isCompletePhone(values.phone)) errors.phone = t.organization.phoneInvalid;
  return errors;
}

function focusFirst(errors: FieldErrors): boolean {
  const first = fieldOrder.find((field) => errors[field] !== undefined);
  if (first === undefined) return false;
  document.getElementById(fieldId(first))?.focus();
  return true;
}

/** The request body; values are already checked. Only `change_iin` carries the participant. */
function requestBody(awardId: string, values: RequestValues): CreateChangeRequestRequest {
  const reason = values.reason.trim();
  if (values.type === 'revoke') return { awardId, type: 'revoke', reason };
  return {
    awardId,
    type: 'change_iin',
    reason,
    payload: {
      iin: normalizeIin(values.iin),
      fullName: values.fullName.trim(),
      phone: toApiPhone(values.phone),
    },
  };
}

/**
 * Field errors from a failed request, or null when the error belongs to the whole form.
 * A 422 path like `payload.iin` comes back as `payload` (validationFields), so only `reason` is
 * marked; payload errors get the general text (the client already checks those fields).
 */
function serverFieldErrors(error: ApiError): FieldErrors | null {
  const t = getT();
  if (error.code === 'SAME_IIN') return { iin: errorText('SAME_IIN') };
  if (error.code !== 'VALIDATION_ERROR') return null;
  return validationFields(error.message).includes('reason') ? { reason: t.organization.fieldInvalid } : null;
}

interface ChangeRequestFormProps {
  award: OrganizationAward;
  /** The request was saved (201). */
  onDone: () => void;
  onCancel: () => void;
  /** The award was revoked or is gone (409 AWARD_REVOKED, 404 NOT_FOUND). */
  onGone: (code: GoneCode) => void;
}

/**
 * Request of a global change of an own award (UC-4 step 1, FE-22): revoke or change of IIN.
 * The new IIN, name and phone live only in this component and are gone when it closes.
 */
export function ChangeRequestForm({ award, onDone, onCancel, onGone }: ChangeRequestFormProps): ReactElement {
  const t = useT();
  const createRequest = useChangeRequestsStore((state) => state.createRequest);
  const [values, setValues] = useState<RequestValues>(emptyValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);
  const changeIin = values.type === 'change_iin';

  function setText(field: Exclude<RequestField, 'type'>) {
    return (event: { target: { value: string } }): void => {
      setValues((current) => ({ ...current, [field]: event.target.value }));
    };
  }

  function setType(event: { target: { value: string } }): void {
    const type = event.target.value;
    if (!isTypeName(type)) return;
    // Participant data is never kept for a revoke.
    setValues((current) => ({ ...current, type, iin: '', fullName: '', phone: '' }));
    setFieldErrors((current) => ({ reason: current.reason }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (inFlight.current) return;

    const errors = validate(values);
    setFieldErrors(errors);
    setFormError(null);
    if (focusFirst(errors)) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      await createRequest(requestBody(award.id, values));
      setValues(emptyValues);
      onDone();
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
    <form
      noValidate
      aria-label={t.organization.changeRequests.formTitle}
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-4"
    >
      <SelectField
        id={fieldId('type')}
        label={t.organization.changeRequests.type}
        value={values.type}
        onChange={setType}
        options={[
          { value: 'revoke', label: t.organization.changeRequests.types.revoke },
          { value: 'change_iin', label: t.organization.changeRequests.types.change_iin },
        ]}
      />
      <TextAreaField
        id={fieldId('reason')}
        label={t.organization.changeRequests.reason}
        hint={t.organization.changeRequests.reasonHint}
        error={fieldErrors.reason}
        value={values.reason}
        onChange={setText('reason')}
        maxLength={MAX_REASON}
        required
      />
      {changeIin && (
        <>
          <FormField
            id={fieldId('iin')}
            label={t.organization.changeRequests.newIin}
            hint={t.organization.changeRequests.newIinHint}
            error={fieldErrors.iin}
            value={values.iin}
            onChange={setText('iin')}
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            required
          />
          <FormField
            id={fieldId('fullName')}
            label={t.organization.changeRequests.fullName}
            hint={t.organization.issueFullNameHint}
            error={fieldErrors.fullName}
            value={values.fullName}
            onChange={setText('fullName')}
            autoComplete="off"
            maxLength={MAX_FULL_NAME}
            required
          />
          <PhoneField
            id={fieldId('phone')}
            label={t.organization.changeRequests.phone}
            hint={t.organization.issuePhoneHint}
            error={fieldErrors.phone}
            value={values.phone}
            onChange={(phone) => setValues((current) => ({ ...current, phone }))}
            autoComplete="off"
            required
          />
        </>
      )}
      <FormAlert message={formError} />
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting || undefined}
          className="min-h-11 w-full rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {submitting ? t.organization.changeRequests.submitting : t.organization.changeRequests.submit}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="min-h-11 w-full rounded-lg border border-ink/20 px-5 py-2 font-medium text-ink hover:bg-ink/5 disabled:opacity-50"
        >
          {t.organization.changeRequests.cancel}
        </button>
      </div>
    </form>
  );
}
