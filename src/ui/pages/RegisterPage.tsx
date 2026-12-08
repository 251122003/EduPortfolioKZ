import { type FormEvent, type ReactElement, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerStudent } from '../../api/auth';
import { ApiError } from '../../api/http';
import { validationFields } from '../../api/validationFields';
import { errorText, getT, useT } from '../../i18n';
import { useLanguageStore } from '../../stores/languageStore';
import type { GuardianRelation } from '../../types/api';
import { checkIin, type IinCheck, isMinorIin, normalizeIin } from '../../validation/iin';
import { isCompletePhone, toApiPhone } from '../../validation/phone';
import {
  CheckboxField,
  FormAlert,
  FormField,
  SelectField,
  SubmitButton,
} from '../components/FormField';
import { PageTitle } from '../components/PageTitle';
import { PhoneField } from '../components/PhoneField';

interface RegisterValues {
  iin: string;
  lastName: string;
  firstName: string;
  middleName: string;
  phone: string;
  password: string;
  consent: boolean;
}

/** Guardian block for a student under 18 (FR-11, UC-1 A6). Lives only in this form. */
interface GuardianValues {
  guardianFullName: string;
  guardianRelation: GuardianRelation | '';
  guardianConsent: boolean;
}

type TextField = Exclude<keyof RegisterValues, 'consent' | 'phone'>;
type FieldName = keyof RegisterValues | keyof GuardianValues;
type FieldErrors = Partial<Record<FieldName, string>>;

const guardianFields = ['guardianFullName', 'guardianRelation', 'guardianConsent'] as const;

/** Fields in screen order, so the first invalid one gets the focus. */
const fieldOrder: FieldName[] = [
  'iin',
  'lastName',
  'firstName',
  'middleName',
  'phone',
  'password',
  ...guardianFields,
  'consent',
];

const relationValues = ['mother', 'father', 'guardian'] as const satisfies readonly GuardianRelation[];

const emptyValues: RegisterValues = {
  iin: '',
  lastName: '',
  firstName: '',
  middleName: '',
  phone: '',
  password: '',
  consent: false,
};

const emptyGuardian: GuardianValues = {
  guardianFullName: '',
  guardianRelation: '',
  guardianConsent: false,
};

/** State passed to /register/otp. Only the otpId: never IIN, phone or guardian data. */
export interface OtpPageState {
  otpId: string;
}

function iinErrors(): Record<Exclude<IinCheck, 'ok'>, string> {
  const t = getT();
  return {
    format: t.register.iinInvalid,
    invalid: t.register.iinNotExist,
  };
}

/** Error text under each guardian field; the same for the client check and a server 422. */
function guardianErrors(): Record<keyof GuardianValues, string> {
  const t = getT();
  return {
    guardianFullName: t.form.required,
    guardianRelation: t.register.guardianRelationRequired,
    guardianConsent: t.register.guardianConsentRequired,
  };
}

function isGuardianField(name: string): name is keyof GuardianValues {
  return guardianFields.some((field) => field === name);
}

function withoutGuardianErrors(errors: FieldErrors): FieldErrors {
  const rest = { ...errors };
  for (const field of guardianFields) delete rest[field];
  return rest;
}

// The IIN is checked as on the server (src/validation/iin.ts); the phone needs all 10 digits
// (src/validation/phone.ts), its operator is checked by the server.
function validate(values: RegisterValues, guardian: GuardianValues, showGuardian: boolean): FieldErrors {
  const t = getT();
  const errors: FieldErrors = {};
  const iinCheck = checkIin(values.iin);
  if (iinCheck !== 'ok') errors.iin = iinErrors()[iinCheck];
  if (values.lastName.trim() === '') errors.lastName = t.form.required;
  if (values.firstName.trim() === '') errors.firstName = t.form.required;
  if (!isCompletePhone(values.phone)) errors.phone = t.register.phoneInvalid;
  if (values.password.length < 8) errors.password = t.register.passwordTooShort;
  if (showGuardian) {
    const texts = guardianErrors();
    if (guardian.guardianFullName.trim() === '') errors.guardianFullName = texts.guardianFullName;
    if (guardian.guardianRelation === '') errors.guardianRelation = texts.guardianRelation;
    if (!guardian.guardianConsent) errors.guardianConsent = texts.guardianConsent;
  }
  if (!values.consent) errors.consent = t.register.consentRequired;
  return errors;
}

/** The server takes one fullName: "Last First Middle", the middle name only when given. */
function fullNameOf(values: RegisterValues): string {
  return [values.lastName, values.firstName, values.middleName]
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(' ');
}

const fieldId = (field: FieldName): string => `register-${field}`;

export function RegisterPage(): ReactElement {
  const t = useT();
  const language = useLanguageStore((state) => state.language);
  const navigate = useNavigate();
  const [values, setValues] = useState<RegisterValues>(emptyValues);
  const [guardian, setGuardian] = useState<GuardianValues>(emptyGuardian);
  // The server counts the age on its own clock; on a birthday it may find a minor the client did not.
  const [serverNeedsGuardian, setServerNeedsGuardian] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // A field to focus after the next render: the guardian block may appear only then.
  const pendingFocus = useRef<FieldName | null>(null);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);

  const showGuardian = isMinorIin(values.iin) || serverNeedsGuardian;

  useEffect(() => {
    if (pendingFocus.current === null) return;
    document.getElementById(fieldId(pendingFocus.current))?.focus();
    pendingFocus.current = null;
  });

  function setText(field: TextField) {
    return (event: { target: { value: string } }): void => {
      setValues((current) => ({ ...current, [field]: event.target.value }));
    };
  }

  function handleIinChange(event: { target: { value: string } }): void {
    const iin = event.target.value;
    setValues((current) => ({ ...current, iin }));
    setServerNeedsGuardian(false);
    // An adult sends no guardian data, so whatever was typed for a minor is dropped.
    if (checkIin(iin) === 'ok' && !isMinorIin(iin)) {
      setGuardian(emptyGuardian);
      setFieldErrors(withoutGuardianErrors);
    }
  }

  function showServerGuardianErrors(fields: (keyof GuardianValues)[]): void {
    const texts = guardianErrors();
    const errors: FieldErrors = {};
    for (const field of fields) errors[field] = texts[field];
    setServerNeedsGuardian(true);
    setFieldErrors(errors);
    pendingFocus.current = fieldOrder.find((field) => errors[field] !== undefined) ?? null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (inFlight.current) return;

    const errors = validate(values, guardian, showGuardian);
    setFieldErrors(errors);
    setFormError(null);
    const firstInvalid = fieldOrder.find((field) => errors[field] !== undefined);
    if (firstInvalid !== undefined) {
      document.getElementById(fieldId(firstInvalid))?.focus();
      return;
    }

    const relation = guardian.guardianRelation;
    inFlight.current = true;
    setSubmitting(true);
    try {
      const { otpId } = await registerStudent({
        iin: normalizeIin(values.iin),
        fullName: fullNameOf(values),
        phone: toApiPhone(values.phone),
        password: values.password,
        locale: language,
        // validate() stops the form without the checkbox, so consent is always true here.
        consent: true,
        // Only for a minor; validate() has checked all three, relation !== '' narrows the type.
        ...(showGuardian && relation !== ''
          ? {
              guardianFullName: guardian.guardianFullName.trim(),
              guardianRelation: relation,
              guardianConsent: true,
            }
          : {}),
      });
      const state: OtpPageState = { otpId };
      navigate('/register/otp', { state });
    } catch (error) {
      inFlight.current = false;
      setSubmitting(false);
      const missing =
        error instanceof ApiError && error.code === 'VALIDATION_ERROR'
          ? validationFields(error.message).filter(isGuardianField)
          : [];
      if (missing.length > 0) {
        showServerGuardianErrors(missing);
        return;
      }
      setFormError(errorText(error instanceof ApiError ? error.code : 'UNKNOWN'));
    }
  }

  const relationOptions = [
    { value: '', label: t.register.guardianRelationPlaceholder },
    ...relationValues.map((value) => ({ value, label: t.register.guardianRelations[value] })),
  ];

  return (
    <section className="mx-auto max-w-md space-y-6">
      <PageTitle>{t.pages.register}</PageTitle>
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4 rounded-xl bg-white p-6 shadow-sm">
        <FormField
          id={fieldId('iin')}
          label={t.register.iin}
          hint={t.register.iinHint}
          error={fieldErrors.iin}
          value={values.iin}
          onChange={handleIinChange}
          inputMode="numeric"
          maxLength={12}
          autoComplete="off"
          required
        />
        <FormField
          id={fieldId('lastName')}
          label={t.register.lastName}
          hint={t.register.nameHint}
          error={fieldErrors.lastName}
          value={values.lastName}
          onChange={setText('lastName')}
          autoComplete="family-name"
          required
        />
        <FormField
          id={fieldId('firstName')}
          label={t.register.firstName}
          error={fieldErrors.firstName}
          value={values.firstName}
          onChange={setText('firstName')}
          autoComplete="given-name"
          required
        />
        <FormField
          id={fieldId('middleName')}
          label={t.register.middleName}
          hint={t.register.middleNameHint}
          value={values.middleName}
          onChange={setText('middleName')}
          autoComplete="additional-name"
        />
        <PhoneField
          id={fieldId('phone')}
          label={t.register.phone}
          hint={t.register.phoneHint}
          error={fieldErrors.phone}
          value={values.phone}
          onChange={(phone) => setValues((current) => ({ ...current, phone }))}
          required
        />
        <FormField
          id={fieldId('password')}
          label={t.register.password}
          hint={t.register.passwordHint}
          error={fieldErrors.password}
          value={values.password}
          onChange={setText('password')}
          type="password"
          autoComplete="new-password"
          required
        />
        {showGuardian && (
          <fieldset className="space-y-4 rounded-lg border border-ink/20 p-4">
            <legend className="px-1 text-sm font-semibold text-ink">{t.register.guardianTitle}</legend>
            <p className="text-sm text-ink/70">{t.register.guardianIntro}</p>
            <FormField
              id={fieldId('guardianFullName')}
              label={t.register.guardianFullName}
              error={fieldErrors.guardianFullName}
              value={guardian.guardianFullName}
              onChange={(event) => {
                const guardianFullName = event.target.value;
                setGuardian((current) => ({ ...current, guardianFullName }));
              }}
              maxLength={255}
              autoComplete="off"
              required
            />
            <SelectField
              id={fieldId('guardianRelation')}
              label={t.register.guardianRelation}
              error={fieldErrors.guardianRelation}
              value={guardian.guardianRelation}
              options={relationOptions}
              onChange={(event) => {
                const picked = event.target.value;
                const guardianRelation = relationValues.find((value) => value === picked) ?? '';
                setGuardian((current) => ({ ...current, guardianRelation }));
              }}
              required
            />
            <CheckboxField
              id={fieldId('guardianConsent')}
              label={t.register.guardianConsent}
              error={fieldErrors.guardianConsent}
              checked={guardian.guardianConsent}
              onChange={(event) => {
                const guardianConsent = event.target.checked;
                setGuardian((current) => ({ ...current, guardianConsent }));
              }}
              required
            />
          </fieldset>
        )}
        <CheckboxField
          id={fieldId('consent')}
          label={t.register.consent}
          error={fieldErrors.consent}
          checked={values.consent}
          onChange={(event) => {
            const consent = event.target.checked;
            setValues((current) => ({ ...current, consent }));
          }}
          required
        />
        {/* Outside the label, so following the link never ticks the box. A new tab keeps the
            entered data: it lives only in this component and is never put in storage. */}
        <p className="-mt-2 pl-8 text-sm">
          <Link
            to="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium text-primary underline hover:text-primary-dark"
          >
            {t.register.privacyLink} <span className="sr-only">{t.home.opensInNewTab}</span>
          </Link>
        </p>
        <FormAlert message={formError} />
        <SubmitButton busy={submitting}>{t.register.submit}</SubmitButton>
      </form>
      <p className="text-center text-sm text-ink/70">
        {t.register.haveAccount}{' '}
        <Link to="/login" className="font-medium text-primary hover:underline">
          {t.register.toLogin}
        </Link>
      </p>
    </section>
  );
}
