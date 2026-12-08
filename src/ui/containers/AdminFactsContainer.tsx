import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { errorText, getT, useT } from '../../i18n';
import { type FactNotice, useAdminFactsStore } from '../../stores/adminFactsStore';
import type { AdminFact, CreateFactRequest, FactThemeName } from '../../types/api';
import { CheckboxField, FormAlert, FormField, SelectField, TextAreaField } from '../components/FormField';
import { formatTimestampDate } from '../format';

const factThemes: readonly FactThemeName[] = [
  'history',
  'science',
  'world',
  'kazakhstan',
  'school',
  'university',
  'books',
];

type FieldName = 'textRu' | 'textKk' | 'sourceName' | 'sourceUrl';
type FieldErrors = Partial<Record<FieldName, string>>;

interface FormValues {
  textRu: string;
  textKk: string;
  sourceName: string;
  sourceUrl: string;
  theme: FactThemeName;
  active: boolean;
}

const emptyValues: FormValues = {
  textRu: '',
  textKk: '',
  sourceName: '',
  sourceUrl: '',
  theme: 'history',
  active: true,
};

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** The same checks as the server (admin-facts.contracts.ts), so most mistakes never reach it. */
function validate(values: FormValues): FieldErrors {
  const t = getT();
  const errors: FieldErrors = {};
  for (const field of ['textRu', 'textKk', 'sourceName', 'sourceUrl'] as const) {
    if (values[field].trim() === '') errors[field] = t.admin.facts.required;
  }
  if (errors.sourceUrl === undefined && !isHttpsUrl(values.sourceUrl.trim())) {
    errors.sourceUrl = t.admin.facts.httpsOnly;
  }
  return errors;
}

function noticeText(notice: FactNotice): string {
  const t = getT();
  if (notice.kind === 'done') return t.admin.facts.done[notice.action];
  return notice.code === 'NOT_FOUND' ? t.admin.facts.notFound : errorText(notice.code);
}

function Notice({ notice }: { notice: FactNotice }): ReactElement {
  if (notice.kind === 'done') {
    return (
      <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 font-medium text-green-800">
        {noticeText(notice)}
      </p>
    );
  }
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
      {noticeText(notice)}
    </p>
  );
}

interface FactFormProps {
  /** The fact being edited; undefined for a new one. */
  fact?: AdminFact;
  busy: boolean;
  /** Resolves true when the server saved the fact. */
  onSubmit: (values: CreateFactRequest) => Promise<boolean>;
  onCancel: () => void;
}

function FactForm({ fact, busy, onSubmit, onCancel }: FactFormProps): ReactElement {
  const t = useT();
  const [values, setValues] = useState<FormValues>(fact === undefined ? emptyValues : { ...fact });
  const [errors, setErrors] = useState<FieldErrors>({});
  const idPrefix = fact === undefined ? 'fact-new' : `fact-${fact.id}`;
  const title = fact === undefined ? t.admin.facts.formAdd : t.admin.facts.formEdit;

  function change<K extends keyof FormValues>(field: K, value: FormValues[K]): void {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const body: CreateFactRequest = {
      textRu: values.textRu.trim(),
      textKk: values.textKk.trim(),
      sourceName: values.sourceName.trim(),
      sourceUrl: values.sourceUrl.trim(),
      theme: values.theme,
      ...(fact === undefined ? { active: values.active } : {}),
    };
    await onSubmit(body);
  }

  return (
    <form
      aria-label={title}
      noValidate
      onSubmit={(event) => void submit(event)}
      className="space-y-3 rounded-xl border border-ink/10 bg-white p-4 shadow-sm"
    >
      <h3 className="text-lg font-semibold">{title}</h3>
      <TextAreaField
        id={`${idPrefix}-ru`}
        label={t.admin.facts.textRu}
        hint={t.admin.facts.textHint}
        maxLength={500}
        value={values.textRu}
        error={errors.textRu}
        onChange={(event) => change('textRu', event.target.value)}
      />
      <TextAreaField
        id={`${idPrefix}-kk`}
        label={t.admin.facts.textKk}
        hint={t.admin.facts.textHint}
        maxLength={500}
        value={values.textKk}
        error={errors.textKk}
        onChange={(event) => change('textKk', event.target.value)}
      />
      <FormField
        id={`${idPrefix}-source-name`}
        label={t.admin.facts.sourceName}
        hint={t.admin.facts.sourceNameHint}
        maxLength={100}
        value={values.sourceName}
        error={errors.sourceName}
        onChange={(event) => change('sourceName', event.target.value)}
      />
      <FormField
        id={`${idPrefix}-source-url`}
        type="url"
        label={t.admin.facts.sourceUrl}
        hint={t.admin.facts.sourceUrlHint}
        maxLength={2048}
        value={values.sourceUrl}
        error={errors.sourceUrl}
        onChange={(event) => change('sourceUrl', event.target.value)}
      />
      <SelectField
        id={`${idPrefix}-theme`}
        label={t.admin.facts.theme}
        value={values.theme}
        options={factThemes.map((theme) => ({
          value: theme,
          label: t.facts.themes[theme],
        }))}
        onChange={(event) => change('theme', factThemes.find((theme) => theme === event.target.value) ?? values.theme)}
      />
      {fact === undefined && (
        <CheckboxField
          id={`${idPrefix}-active`}
          label={t.admin.facts.active}
          checked={values.active}
          onChange={(event) => change('active', event.target.checked)}
        />
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy || undefined}
          className="min-h-11 w-full rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50 sm:w-auto"
        >
          {busy ? t.admin.running : fact === undefined ? t.admin.facts.create : t.admin.facts.save}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-5 font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50 sm:w-auto"
        >
          {t.admin.facts.cancel}
        </button>
      </div>
    </form>
  );
}

interface FactCardProps {
  fact: AdminFact;
  /** Id of the fact whose request runs now ('new' for a create); one request at a time. */
  saving: string | null;
  onEdit: () => void;
  onToggle: () => void;
}

function FactCard({ fact, saving, onEdit, onToggle }: FactCardProps): ReactElement {
  const t = useT();
  return (
    <article aria-label={fact.textRu} className="space-y-3 rounded-xl border border-ink/10 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
          <span className="sr-only">{t.admin.facts.theme}: </span>
          {t.facts.themes[fact.theme]}
        </p>
        <p
          className={`rounded-full px-3 py-1 text-sm font-medium ${
            fact.active ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-800'
          }`}
        >
          <span className="sr-only">{t.admin.facts.statusLabel}: </span>
          {fact.active ? t.admin.facts.status.active : t.admin.facts.status.inactive}
        </p>
      </div>
      <p className="break-words">{fact.textRu}</p>
      <p className="break-words text-ink/80">{fact.textKk}</p>
      <p className="text-sm text-ink/70">
        {t.facts.source}{' '}
        <a href={fact.sourceUrl} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">
          {fact.sourceName}
        </a>
      </p>
      <p className="text-sm text-ink/70">{t.admin.facts.createdAt(formatTimestampDate(fact.createdAt))}</p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onEdit}
          disabled={saving !== null}
          className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-5 font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50 sm:w-auto"
        >
          {t.admin.facts.edit}
        </button>
        <button
          type="button"
          onClick={onToggle}
          disabled={saving !== null}
          aria-busy={saving === fact.id || undefined}
          className="min-h-11 w-full rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50 sm:w-auto"
        >
          {saving === fact.id ? t.admin.running : fact.active ? t.admin.facts.disable : t.admin.facts.enable}
        </button>
      </div>
    </article>
  );
}

/** BE-34: the admin lists, adds, edits and turns on/off the facts of the week. */
export function AdminFactsContainer(): ReactElement {
  const t = useT();
  const facts = useAdminFactsStore((state) => state.facts);
  const loading = useAdminFactsStore((state) => state.loading);
  const error = useAdminFactsStore((state) => state.error);
  const saving = useAdminFactsStore((state) => state.saving);
  const notice = useAdminFactsStore((state) => state.notice);
  const loadFacts = useAdminFactsStore((state) => state.loadFacts);
  const createFact = useAdminFactsStore((state) => state.createFact);
  const updateFact = useAdminFactsStore((state) => state.updateFact);
  /** 'new' while the add form is open, a fact id while that fact is edited, null otherwise. */
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    // A notice from an earlier visit is out of date.
    useAdminFactsStore.setState({ notice: null });
    void loadFacts();
  }, [loadFacts]);

  let body: ReactElement;
  if (error !== null) {
    body = (
      <div className="space-y-3">
        <FormAlert message={errorText(error)} />
        <button
          type="button"
          onClick={() => void loadFacts()}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  } else if (facts === null) {
    body = (
      <p role="status" className="text-ink/70">
        {t.common.loading}
      </p>
    );
  } else if (facts.length === 0) {
    body = <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.admin.facts.empty}</p>;
  } else {
    body = (
      <ul aria-label={t.admin.facts.listLabel} className="grid gap-3">
        {facts.map((fact) => (
          <li key={fact.id}>
            {editing === fact.id ? (
              <FactForm
                fact={fact}
                busy={saving === fact.id}
                onSubmit={async (values) => {
                  const ok = await updateFact(fact.id, values);
                  if (ok) setEditing(null);
                  return ok;
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <FactCard
                fact={fact}
                saving={saving}
                onEdit={() => setEditing(fact.id)}
                onToggle={() => void updateFact(fact.id, { active: !fact.active })}
              />
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="facts-title" className="space-y-3">
      <div className="space-y-1">
        <h2 id="facts-title" className="text-xl font-bold">
          {t.admin.facts.title}
        </h2>
        <p className="text-ink/70">{t.admin.facts.intro}</p>
      </div>
      {notice !== null && <Notice notice={notice} />}
      {editing === 'new' ? (
        <FactForm
          busy={saving === 'new'}
          onSubmit={async (values) => {
            const ok = await createFact(values);
            if (ok) setEditing(null);
            return ok;
          }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        facts !== null && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            disabled={saving !== null}
            className="min-h-11 rounded-lg bg-primary px-5 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
          >
            {t.admin.facts.add}
          </button>
        )
      )}
      {body}
    </section>
  );
}
