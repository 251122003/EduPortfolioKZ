import { type ChangeEvent, type ComponentProps, type ReactElement, useLayoutEffect, useRef } from 'react';
import { editPhone, formatPhone } from '../../validation/phone';
import { FormField } from './FormField';

type PhoneFieldProps = Omit<ComponentProps<typeof FormField>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  /**
   * The entered number as this field gave it to onChange (a source of src/validation/phone.ts,
   * e.g. "+77011234567" or "7701"). Check it with isCompletePhone, send it with toApiPhone.
   */
  value: string;
  onChange: (value: string) => void;
};

/**
 * Phone input (FE-26): takes 87011234567, +77011234567, 77011234567 or 7011234567, typed or pasted,
 * and shows "+7 701 123 45 67". The state keeps the entered digits, so the "+7 " added for display
 * never mixes with them. The caret stays after the same digit while the text is formatted.
 */
export function PhoneField({ value, onChange, autoComplete = 'tel', ...fieldProps }: PhoneFieldProps): ReactElement {
  // Where to put the caret after React writes the formatted value.
  const caret = useRef<{ input: HTMLInputElement; position: number } | null>(null);

  useLayoutEffect(() => {
    if (caret.current === null) return;
    const { input, position } = caret.current;
    caret.current = null;
    if (document.activeElement === input) input.setSelectionRange(position, position);
  });

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    const input = event.target;
    const native = event.nativeEvent;
    const forward = 'inputType' in native && native.inputType === 'deleteContentForward';
    const edit = editPhone(value, input.value, input.selectionStart ?? input.value.length, forward);
    caret.current = { input, position: edit.caret };
    onChange(edit.source);
  }

  return (
    <FormField
      {...fieldProps}
      value={formatPhone(value)}
      onChange={handleChange}
      type="tel"
      inputMode="tel"
      autoComplete={autoComplete}
    />
  );
}
