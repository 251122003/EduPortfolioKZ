import { type FormEvent, type ReactElement, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/http';
import { registerOrganization } from '../../api/organizationRegistration';
import { validationFields } from '../../api/validationFields';
import { errorText, getT, useT } from '../../i18n';
import type { OrganizationTypeName } from '../../types/api';
import { FormAlert, FormField, SelectField, SubmitButton } from '../components/FormField';
import { PageTitle } from '../components/PageTitle';

// Form state lives only in this component: BIN, email and password never go to a store or a log.
interface OrganizationValues {
  name: string;
  bin: string;
  type: OrganizationTypeName;
  contact: string;
  email: string;
  password: string;
}

type OrganizationField = keyof OrganizationValues;
type FieldErrors = Partial<Record<OrganizationField, string>>;

/** Fields in screen order, so the first invalid one gets the focus. */
const fieldOrder: OrganizationField[] = ['name', 'bin', 'type', 'contact', 'email', 'password'];

const emptyValues: OrganizationValues = {
  name: '',
  bin: '',
  type: 'school',
  contact: '',
  email: '',
  password: '',
};

// Same list and rules as backend/src/organizations/organizations.contracts.ts (the server checks again).
const organizationTypes: readonly OrganizationTypeName[] = ['school', 'university', 'organizer', 'other'];
const MAX_TEXT = 255;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
/** The contact is stored in plain text, so it must not hold a phone number (10 or 11 digits). */
const MAX_CONTACT_DIGITS = 9;

function typeOptions(): { value: OrganizationTypeName; label: string }[] {
  const t = getT();
  return organizationTypes.map((type) => ({ value: type, label: t.organizationRegister.types[type] }));
}

function textError(value: string): string | undefined {
  const t = getT();
  const trimmed = value.trim();
  if (trimmed === '') return t.form.required;
  if (trimmed.length > MAX_TEXT) return t.organizationRegister.tooLong;
  return undefined;
}

function validate(values: OrganizationValues): FieldErrors {
  const t = getT().organizationRegister;
  const errors: FieldErrors = {};
  const nameError = textError(values.name);
  if (nameError !== undefined) errors.name = nameError;
  if (!/^\d{12}$/.test(values.bin)) errors.bin = t.binInvalid;
  const contactError = textError(values.contact);
  if (contactError !== undefined) errors.contact = contactError;
  else if ((values.contact.match(/\d/g) ?? []).length > MAX_CONTACT_DIGITS) errors.contact = t.contactHasPhone;
  const email = values.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > MAX_TEXT) errors.email = t.emailInvalid;
  if (values.password.length < MIN_PASSWORD) errors.password = t.passwordTooShort;
  else if (values.password.length > MAX_PASSWORD) errors.password = t.passwordTooLong;
  return errors;
}

const fieldId = (field: OrganizationField): string => `organization-${field}`;

function focusFirst(errors: FieldErrors): boolean {
  const first = fieldOrder.find((field) => errors[field] !== undefined);
  if (first === undefined) return false;
  document.getElementById(fieldId(first))?.focus();
  return true;
}

/** Field errors from a failed request, or null when the error belongs to the whole form. */
function serverFieldErrors(error: unknown): FieldErrors | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'ORGANIZATION_BIN_EXISTS') return { bin: errorText(error.code) };
  if (error.code === 'LOGIN_EXISTS') return { email: errorText(error.code) };
  if (error.code !== 'VALIDATION_ERROR') return null;
  const errors: FieldErrors = {};
  for (const name of validationFields(error.message)) {
    const field = fieldOrder.find((item) => item === name);
    if (field !== undefined) errors[field] = getT().organizationRegister.fieldInvalid;
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

/** /register/organization (FR-1): the organization request with its first staff account. */
export function RegisterOrganizationPage(): ReactElement {
  const t = useT();
  const [values, setValues] = useState<OrganizationValues>(emptyValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  // Blocks a second submit before React re-renders the disabled button.
  const inFlight = useRef(false);

  function setText(field: Exclude<OrganizationField, 'type'>) {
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

    inFlight.current = true;
    setSubmitting(true);
    try {
      await registerOrganization({
        name: values.name.trim(),
        bin: values.bin,
        type: values.type,
        contact: values.contact.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      // Nothing of the request is kept after success, the password included.
      setValues(emptyValues);
      setSent(true);
    } catch (error) {
      const fields = serverFieldErrors(error);
      if (fields !== null) {
        setFieldErrors(fields);
        focusFirst(fields);
      } else {
        setFormError(errorText(error instanceof ApiError ? error.code : 'UNKNOWN'));
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <section className="mx-auto max-w-md space-y-6">
        <PageTitle>{t.pages.registerOrganization}</PageTitle>
        <div className="space-y-4 rounded-xl bg-white p-4 shadow-sm sm:p-6">
          <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-green-800">
            {t.organizationRegister.sent}
          </p>
          <Link
            to="/login"
            className="flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-6 py-3 font-medium text-white hover:bg-primary-dark"
          >
            {t.organizationRegister.toLogin}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-md space-y-6">
      <PageTitle>{t.pages.registerOrganization}</PageTitle>
      <p className="text-ink/70">{t.organizationRegister.intro}</p>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4 rounded-xl bg-white p-4 shadow-sm sm:p-6"
      >
        <FormField
          id={fieldId('name')}
          label={t.organizationRegister.name}
          hint={t.organizationRegister.nameHint}
          error={fieldErrors.name}
          value={values.name}
          onChange={setText('name')}
          maxLength={MAX_TEXT}
          autoComplete="organization"
          required
        />
        <FormField
          id={fieldId('bin')}
          label={t.organizationRegister.bin}
          hint={t.organizationRegister.binHint}
          error={fieldErrors.bin}
          value={values.bin}
          onChange={setText('bin')}
          inputMode="numeric"
          maxLength={12}
          autoComplete="off"
          required
        />
        <SelectField
          id={fieldId('type')}
          label={t.organizationRegister.type}
          error={fieldErrors.type}
          options={typeOptions()}
          value={values.type}
          onChange={(event) => {
            const type = organizationTypes.find((item) => item === event.target.value) ?? 'school';
            setValues((current) => ({ ...current, type }));
          }}
          required
        />
        <FormField
          id={fieldId('contact')}
          label={t.organizationRegister.contact}
          hint={t.organizationRegister.contactHint}
          error={fieldErrors.contact}
          value={values.contact}
          onChange={setText('contact')}
          maxLength={MAX_TEXT}
          autoComplete="off"
          required
        />
        <FormField
          id={fieldId('email')}
          label={t.organizationRegister.email}
          hint={t.organizationRegister.emailHint}
          error={fieldErrors.email}
          value={values.email}
          onChange={setText('email')}
          type="email"
          maxLength={MAX_TEXT}
          autoComplete="email"
          required
        />
        <FormField
          id={fieldId('password')}
          label={t.organizationRegister.password}
          hint={t.organizationRegister.passwordHint}
          error={fieldErrors.password}
          value={values.password}
          onChange={setText('password')}
          type="password"
          autoComplete="new-password"
          required
        />
        <FormAlert message={formError} />
        <SubmitButton busy={submitting}>{t.organizationRegister.submit}</SubmitButton>
      </form>
      <p className="text-center text-sm text-ink/70">
        {t.organizationRegister.haveAccount}{' '}
        <Link to="/login" className="font-medium text-primary hover:underline">
          {t.organizationRegister.login}
        </Link>
      </p>
    </section>
  );
}
