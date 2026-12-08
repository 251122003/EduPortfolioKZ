/**
 * Kazakhstan mobile number input (FE-26). The server brings a phone to +7XXXXXXXXXX
 * (`normalizePhone` in backend/src/common/identity/identity-crypto.ts); it cannot be imported
 * here (it lives next to node:crypto), so the prefix rules are repeated:
 * 87011234567, +77011234567, 77011234567 and 7011234567 are the same number.
 *
 * A phone field keeps the "source": what the user entered, brought to one of these forms:
 * - `''` or `'+'`: empty, or a lone plus while typing;
 * - `'+7' + digits`: the country prefix is known (`+7`, `007`, a leading `8`, or 11+ digits that start with 77);
 * - plain digits: the prefix is not known yet (`7`, `77`, … `7701123456`); an 11th digit may still
 *   turn the first 7 into the country code;
 * - `'+' + digits` with another country code (`+998…`, `+1…`, `00998…`): kept as entered and never valid.
 * The "+7 " on the screen is only formatting and is never read back as digits of the number.
 */

/** Number of digits after the country code. */
const NATIONAL_LENGTH = 10;

const PREFIX = '+7';

const digitsOf = (text: string): string => text.replace(/\D/g, '');

/** Brings any text (typed, pasted, a stored source) to a source. Applying it twice changes nothing. */
export function parsePhoneInput(text: string): string {
  const trimmed = text.trim();
  let digits = digitsOf(trimmed);
  let international = trimmed.startsWith('+');
  // "00" is the international prefix as well: 007… is +7…, 00998… is +998….
  if (!international && digits.startsWith('00')) {
    international = true;
    digits = digits.slice(2);
  }
  if (international) {
    if (digits === '') return '+';
    // Another country code is kept as it is: it must never become a Kazakhstan number.
    return digits.startsWith('7') ? `${PREFIX}${digits.slice(1)}` : `+${digits}`;
  }
  if (digits.startsWith('8')) return `${PREFIX}${digits.slice(1)}`;
  // 77011234567: the first 7 is the country code. Only with 77, so 70112345679 stays too long
  // instead of turning into 0112345679.
  if (digits.length > NATIONAL_LENGTH && digits.startsWith('77')) return `${PREFIX}${digits.slice(1)}`;
  return digits;
}

/** True for a number with an explicit country code other than +7. */
export function isForeignPhone(text: string): boolean {
  const source = parsePhoneInput(text);
  return source.startsWith('+') && source !== '+' && !source.startsWith(PREFIX);
}

/** Digits after the country code, extra digits included; '' for another country code. */
export function phoneNational(text: string): string {
  const source = parsePhoneInput(text);
  if (source.startsWith(PREFIX)) return source.slice(PREFIX.length);
  return source.startsWith('+') ? '' : source;
}

/**
 * "+7 701 123 45 67". An incomplete number is formatted as far as it goes ("+7 701 12"), extra
 * digits stay visible after a space ("+7 701 123 45 67 9"), another country code is shown as entered.
 */
export function formatPhone(text: string): string {
  const source = parsePhoneInput(text);
  if (source === '' || source === '+' || isForeignPhone(source)) return source;
  const national = phoneNational(source);
  if (national === '') return PREFIX;
  const groups = [
    national.slice(0, 3),
    national.slice(3, 6),
    national.slice(6, 8),
    national.slice(8, 10),
    national.slice(10),
  ];
  return [PREFIX, ...groups.filter((group) => group !== '')].join(' ');
}

/** True when exactly 10 digits follow +7. The operator is checked by the server. */
export function isCompletePhone(text: string): boolean {
  return !isForeignPhone(text) && phoneNational(text).length === NATIONAL_LENGTH;
}

/** The value sent to the API: +7XXXXXXXXXX, the form the server's `normalizePhone` gives. Only for a complete phone. */
export function toApiPhone(text: string): string {
  return `${PREFIX}${phoneNational(text)}`;
}

/**
 * A deletion that took only a space keeps every digit, so formatting would bring the space back
 * and the key would seem dead. Remove the digit next to it instead: before it for Backspace,
 * after it for Delete. The "+7" prefix is never removed this way.
 */
function dropDigitNextTo(text: string, caret: number, forward: boolean): { text: string; caret: number } {
  if (forward) {
    for (let i = Math.max(caret, PREFIX.length); i < text.length; i += 1) {
      if (/\d/.test(text[i])) return { text: text.slice(0, i) + text.slice(i + 1), caret };
    }
  } else {
    for (let i = caret - 1; i >= PREFIX.length; i -= 1) {
      if (/\d/.test(text[i])) return { text: text.slice(0, i) + text.slice(i + 1), caret: i };
    }
  }
  return { text, caret };
}

/** Caret position with `digitsAfter` digits to its right, right after the digit before it. */
function caretBefore(shown: string, digitsAfter: number): number {
  const floor = shown.startsWith(`${PREFIX} `) ? PREFIX.length + 1 : 0;
  let position = shown.length;
  let seen = 0;
  while (seen < digitsAfter && position > floor) {
    position -= 1;
    if (/\d/.test(shown[position])) seen += 1;
  }
  while (position > floor && !/\d/.test(shown[position - 1])) position -= 1;
  return position;
}

export interface PhoneEdit {
  /** The new source for the form state. */
  source: string;
  /** Where the caret goes in formatPhone(source). */
  caret: number;
}

/**
 * One change of the field: `previous` is the source before it, `input` the text of the input after
 * it, `caret` the caret in that text, `forward` true for the Delete key.
 */
export function editPhone(previous: string, input: string, caret: number, forward = false): PhoneEdit {
  const before = parsePhoneInput(previous);
  const shown = formatPhone(before);
  let text = input;
  let position = caret;
  let source: string;

  if (shown.startsWith(PREFIX) && text.startsWith(PREFIX)) {
    // The "+7" on the screen stays: the number is the digits after it. This also covers a whole
    // number pasted with +7 over the old one (Ctrl+A, then paste).
    if (text.length < shown.length && digitsOf(text.slice(PREFIX.length)) === phoneNational(before)) {
      ({ text, caret: position } = dropDigitNextTo(text, position, forward));
    }
    const known = before.startsWith(PREFIX) ? PREFIX : '';
    source = parsePhoneInput(known + digitsOf(text.slice(PREFIX.length)));
  } else if (
    shown.startsWith(`${PREFIX} `) &&
    text.length < shown.length &&
    text.length >= shown.length - PREFIX.length - 1 &&
    text.endsWith(shown.slice(PREFIX.length + 1))
  ) {
    // Only the "+7 " before the number was deleted: the prefix is not part of the number.
    return { source: before, caret: PREFIX.length + 1 };
  } else {
    // Anything else replaces the whole number: typing into an empty field, Ctrl+A and typing or
    // pasting, deleting down to "+" or nothing. The old source is not used.
    source = parsePhoneInput(text);
  }

  return { source, caret: caretBefore(formatPhone(source), digitsOf(text.slice(position)).length) };
}
