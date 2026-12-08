import { fireEvent, render, screen } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { isCompletePhone, isForeignPhone, toApiPhone } from '../../validation/phone';
import { PhoneField } from './PhoneField';

/** What the form holds: the last value the field gave to onChange. */
let lastValue = '';

function Harness(): ReactElement {
  const [value, setValue] = useState('');
  return (
    <PhoneField
      id="phone"
      label="Телефон"
      value={value}
      onChange={(next) => {
        lastValue = next;
        setValue(next);
      }}
    />
  );
}

function renderField(): void {
  lastValue = '';
  render(<Harness />);
}

function field(): HTMLInputElement {
  const input = screen.getByLabelText('Телефон');
  if (!(input instanceof HTMLInputElement)) throw new Error('not an input');
  return input;
}

/**
 * An edit as the browser makes it: the new text of the input with the caret at `caret`.
 * The native setter, so React sees a change; then the caret; then the input event.
 */
function edit(value: string, caret = value.length): void {
  const input = field();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.setSelectionRange(caret, caret);
  fireEvent.input(input);
}

/** Key presses at the end of the field, one character at a time. */
function typeKeys(text: string): void {
  for (const char of text) edit(field().value + char);
}

/** Ctrl+A, then Ctrl+V: the selected text is replaced by the pasted one. */
function selectAllAndPaste(text: string): void {
  field().focus();
  field().setSelectionRange(0, field().value.length);
  edit(text);
}

const variants = ['77011234567', '87011234567', '+77011234567', '7011234567'];

describe('PhoneField', () => {
  it('is a tel input found by its label', () => {
    renderField();
    expect(field()).toHaveAttribute('type', 'tel');
    expect(field()).toHaveAttribute('inputmode', 'tel');
    expect(field()).toHaveAttribute('autocomplete', 'tel');
  });

  // Regression: 77011234567 typed key by key gave "+7 770 112 34 56", because the "+7" added
  // for display was read back as digits of the number.
  it.each(variants)('typed key by key, %s shows +7 701 123 45 67 and gives +77011234567', (raw) => {
    renderField();
    typeKeys(raw);
    expect(field()).toHaveValue('+7 701 123 45 67');
    expect(isCompletePhone(lastValue)).toBe(true);
    expect(toApiPhone(lastValue)).toBe('+77011234567');
  });

  it.each(variants)('pasted, %s shows +7 701 123 45 67 and gives +77011234567', (raw) => {
    renderField();
    edit(raw);
    expect(field()).toHaveValue('+7 701 123 45 67');
    expect(toApiPhone(lastValue)).toBe('+77011234567');
  });

  it('keeps 77011234567 stable when its last digit is deleted', () => {
    renderField();
    typeKeys('77011234567');
    edit(field().value.slice(0, -1));
    expect(field()).toHaveValue('+7 701 123 45 6');
    expect(isCompletePhone(lastValue)).toBe(false);
  });

  it.each([
    ['typed', (): void => typeKeys('870112345679')],
    ['pasted', (): void => edit('+7 701 123 45 679')],
  ])('shows an extra %s digit instead of dropping it, and the number is not accepted', (_how, enter) => {
    renderField();
    enter();
    expect(field()).toHaveValue('+7 701 123 45 67 9');
    expect(isCompletePhone(lastValue)).toBe(false);
  });

  it.each(['87771234567', '+7 (777) 123-45-67', '7771234567', '77771234567'])(
    'Ctrl+A and paste of %s replaces the whole filled number',
    (pasted) => {
      renderField();
      edit('87011234567');
      expect(field()).toHaveValue('+7 701 123 45 67');

      selectAllAndPaste(pasted);

      expect(field()).toHaveValue('+7 777 123 45 67');
      expect(toApiPhone(lastValue)).toBe('+77771234567');
      expect(lastValue).not.toContain('701');
    },
  );

  it.each(['+998 90 123 45 67', '+1 202 555 0123', '00998901234567'])(
    'keeps %s with another country code as entered and does not accept it',
    (raw) => {
      renderField();
      edit(raw);
      expect(field().value).not.toMatch(/^\+7/);
      expect(field().value.replace(/\D/g, '')).toBe(raw.replace(/\D/g, '').replace(/^00/, ''));
      expect(isForeignPhone(lastValue)).toBe(true);
      expect(isCompletePhone(lastValue)).toBe(false);
    },
  );

  it('Ctrl+A and paste of a number with another country code replaces the old one and is not accepted', () => {
    renderField();
    edit('87011234567');
    selectAllAndPaste('+998 90 123 45 67');
    expect(field()).toHaveValue('+998901234567');
    expect(isCompletePhone(lastValue)).toBe(false);
  });

  it('typed key by key, another country code is not turned into +7', () => {
    renderField();
    typeKeys('+998901234567');
    expect(field()).toHaveValue('+998901234567');
    expect(isCompletePhone(lastValue)).toBe(false);
  });

  it('Backspace on a space removes the digit before it and keeps the caret there', () => {
    renderField();
    edit('+7701123');
    expect(field()).toHaveValue('+7 701 123');
    field().focus();

    // "+7 701| 123" → Backspace deletes the space after 701.
    edit('+7 701123', 6);

    expect(field()).toHaveValue('+7 701 23');
    expect(field().selectionStart).toBe(5);
  });

  it('keeps the caret after the same digit when a digit is deleted in the middle', () => {
    renderField();
    edit('87011234567');
    field().focus();

    // "+7 701 1|23 45 67" → Backspace deletes the 1 after the space.
    edit('+7 701 23 45 67', 7);

    expect(field()).toHaveValue('+7 701 234 56 7');
    // Right after "701", where the deleted digit was.
    expect(field().selectionStart).toBe(6);
  });

  it('does not delete the +7 prefix by itself, but can be cleared completely', () => {
    renderField();
    edit('87011234567');
    edit('+ 701 123 45 67', 1);
    expect(field()).toHaveValue('+7 701 123 45 67');

    edit('');
    expect(field()).toHaveValue('');
    expect(lastValue).toBe('');
  });
});
