// Browser check of a Kazakhstan IIN, the same rules as the server (backend/src/common/identity/iin.ts).
// 12 digits: YYMMDD birth date, digit 7 is century and sex (1-6), digits 8-11 serial, digit 12 check digit.

const FIRST_WEIGHTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const SECOND_WEIGHTS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 2];

const CENTURY_BY_DIGIT: Readonly<Record<string, number>> = {
  '1': 1800,
  '2': 1800,
  '3': 1900,
  '4': 1900,
  '5': 2000,
  '6': 2000,
};

/** 'format': not 12 digits; 'invalid': 12 digits, but no such IIN can exist. */
export type IinCheck = 'ok' | 'format' | 'invalid';

/** Removes spaces and dashes that people type between digit groups. */
export function normalizeIin(input: string): string {
  return input.replace(/[\s-]/g, '');
}

/** Birth date (UTC midnight) encoded in a 12-digit IIN, or null when the date part is impossible. */
function birthDateOf(iin: string): Date | null {
  const century = CENTURY_BY_DIGIT[iin[6]];
  if (century === undefined) return null;
  const year = century + Number(iin.slice(0, 2));
  const month = Number(iin.slice(2, 4));
  const day = Number(iin.slice(4, 6));
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls 31 February into March, so compare the parts back.
  const sameDate =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return sameDate ? date : null;
}

/** Check digit from the first 11 digits, or null when both passes give 10. */
function checkDigit(iin: string): number | null {
  const digits = iin.slice(0, 11).split('').map(Number);
  const weightedSum = (weights: number[]): number =>
    digits.reduce((sum, digit, i) => sum + digit * weights[i], 0) % 11;

  const first = weightedSum(FIRST_WEIGHTS);
  if (first !== 10) return first;
  const second = weightedSum(SECOND_WEIGHTS);
  return second === 10 ? null : second;
}

/** Checks the IIN as the server does: format, century digit, birth date and check digit. */
export function checkIin(input: string): IinCheck {
  const iin = normalizeIin(input);
  if (!/^\d{12}$/.test(iin)) return 'format';
  if (birthDateOf(iin) === null) return 'invalid';
  return checkDigit(iin) === Number(iin[11]) ? 'ok' : 'invalid';
}

/**
 * True when a valid IIN belongs to someone under 18 on `today`, counted like isMinor on the
 * server (UTC birth date). False while the IIN is incomplete or invalid.
 */
export function isMinorIin(input: string, today: Date = new Date()): boolean {
  if (checkIin(input) !== 'ok') return false;
  const birth = birthDateOf(normalizeIin(input));
  if (birth === null) return false;
  const eighteenth = new Date(
    Date.UTC(birth.getUTCFullYear() + 18, birth.getUTCMonth(), birth.getUTCDate()),
  );
  return today < eighteenth;
}
