import { describe, expect, it } from 'vitest';
import {
  editPhone,
  formatPhone,
  isCompletePhone,
  isForeignPhone,
  parsePhoneInput,
  phoneNational,
  toApiPhone,
} from './phone';

/** Types the text one key at a time at the end of the field, as the input does. */
function typeByChar(text: string): string {
  let source = '';
  for (const char of text) {
    const input = formatPhone(source) + char;
    source = editPhone(source, input, input.length).source;
  }
  return source;
}

/** Backspace at the end, `times` times. */
function backspace(start: string, times: number): string {
  let source = start;
  for (let i = 0; i < times; i += 1) {
    const input = formatPhone(source).slice(0, -1);
    source = editPhone(source, input, input.length).source;
  }
  return source;
}

const variants = ['87011234567', '+77011234567', '77011234567', '7011234567'];

describe('phone input', () => {
  it.each(variants)('reads a pasted %s as +7 701 123 45 67', (raw) => {
    expect(formatPhone(raw)).toBe('+7 701 123 45 67');
    expect(isCompletePhone(raw)).toBe(true);
    expect(toApiPhone(raw)).toBe('+77011234567');
  });

  it.each(variants)('reads %s typed key by key the same way as pasted', (raw) => {
    const source = typeByChar(raw);
    expect(formatPhone(source)).toBe('+7 701 123 45 67');
    expect(toApiPhone(source)).toBe('+77011234567');
  });

  it.each(['8 (701) 123-45-67', '+7 (701) 123 45 67', ' 701-123-45-67 ', '007 701 123 45 67'])(
    'accepts a pasted number with separators: %s',
    (raw) => {
      expect(formatPhone(raw)).toBe('+7 701 123 45 67');
    },
  );

  it('keeps the parsed source stable', () => {
    for (const raw of [...variants, '7', '7701123456', '+998901234567', '+', '']) {
      expect(parsePhoneInput(parsePhoneInput(raw))).toBe(parsePhoneInput(raw));
    }
  });

  it('keeps numbers that start with 77 apart from the country code', () => {
    expect(formatPhone(typeByChar('7771234567'))).toBe('+7 777 123 45 67');
    expect(formatPhone(typeByChar('77771234567'))).toBe('+7 777 123 45 67');
    expect(formatPhone(typeByChar('+77771234567'))).toBe('+7 777 123 45 67');
  });

  it('shows extra digits and does not accept the number', () => {
    expect(formatPhone('870112345679')).toBe('+7 701 123 45 67 9');
    expect(isCompletePhone('870112345679')).toBe(false);
    expect(formatPhone(typeByChar('870112345679'))).toBe('+7 701 123 45 67 9');
    // 7011234567 and one more digit: too long, never read as 0112345679.
    expect(formatPhone('70112345679')).toBe('+7 701 123 45 67 9');
    expect(isCompletePhone('70112345679')).toBe(false);
  });

  it('keeps another country code as entered and never accepts it', () => {
    for (const raw of ['+998 90 123 45 67', '+1 202 555 0123', '00998901234567']) {
      expect(isForeignPhone(raw)).toBe(true);
      expect(isCompletePhone(raw)).toBe(false);
      expect(phoneNational(raw)).toBe('');
      expect(formatPhone(raw)).not.toContain('+7');
    }
    expect(formatPhone('+998 90 123 45 67')).toBe('+998901234567');
    expect(formatPhone(typeByChar('+998901234567'))).toBe('+998901234567');
  });

  it('formats an incomplete number and does not accept it', () => {
    expect(formatPhone('870112')).toBe('+7 701 12');
    expect(formatPhone('701123456')).toBe('+7 701 123 45 6');
    expect(isCompletePhone('701123456')).toBe(false);
    expect(isCompletePhone('')).toBe(false);
  });

  it('shows the prefix while only it is typed', () => {
    expect(formatPhone('+')).toBe('+');
    expect(formatPhone('+7')).toBe('+7');
    expect(formatPhone('8')).toBe('+7');
    expect(formatPhone('')).toBe('');
    expect(formatPhone('abc')).toBe('');
  });

  it('deletes digits one by one without the number jumping', () => {
    const full = typeByChar('77011234567');
    expect(formatPhone(backspace(full, 1))).toBe('+7 701 123 45 6');
    expect(formatPhone(backspace(full, 6))).toBe('+7 701 1');
    expect(formatPhone(backspace(full, 10))).toBe('+7');
    // "+7 7" → "+7 " → "".
    expect(formatPhone(backspace('7', 1))).toBe('');
    expect(formatPhone(backspace('+7', 1))).toBe('+');
    expect(formatPhone(backspace('+7', 2))).toBe('');
  });

  it('does not delete the +7 prefix on its own', () => {
    // "+7| 701" → Backspace: "+ 701".
    expect(editPhone('+7701', '+ 701', 1)).toEqual({ source: '+7701', caret: 3 });
  });

  it('replaces the whole number on Ctrl+A and paste', () => {
    const old = '+77011234567';
    for (const pasted of ['87771234567', '+7 (777) 123-45-67', '7771234567', '77771234567']) {
      const { source } = editPhone(old, pasted, pasted.length);
      expect(formatPhone(source)).toBe('+7 777 123 45 67');
      expect(toApiPhone(source)).toBe('+77771234567');
    }
    const { source } = editPhone(old, '+998 90 123 45 67', 17);
    expect(isForeignPhone(source)).toBe(true);
    expect(isCompletePhone(source)).toBe(false);
  });
});
