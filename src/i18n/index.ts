import { type Language, useLanguageStore } from '../stores/languageStore';
import { kk } from './kk';
import { type Messages, ru } from './ru';

const dictionaries: Record<Language, Messages> = { ru, kk };

/** Texts of the current language for a component; it re-renders when the language changes. */
export function useT(): Messages {
  const language = useLanguageStore((state) => state.language);
  return dictionaries[language];
}

/** Texts of the current language outside React (helpers, event handlers); does not subscribe. */
export function getT(): Messages {
  return dictionaries[useLanguageStore.getState().language];
}

type ErrorCode = keyof Messages['errors'];

function isKnownErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ru.errors, code);
}

/** User-facing text for an API error code; unknown codes get a generic text. */
export function errorText(code: string): string {
  const t = getT();
  return isKnownErrorCode(code) ? t.errors[code] : t.errors.UNKNOWN;
}

type SubjectCode = keyof Messages['awards']['subjects'];

function isKnownSubject(code: string): code is SubjectCode {
  return Object.hasOwn(ru.awards.subjects, code);
}

/** Name of an event subject; a code without a translation is shown as it is. */
export function subjectText(code: string): string {
  return isKnownSubject(code) ? getT().awards.subjects[code] : code;
}
