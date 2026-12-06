import { describe, expect, it } from 'vitest';
import { validationFields } from './validationFields';

describe('validationFields', () => {
  it('takes the field names from the message', () => {
    expect(validationFields('iin: Invalid IIN; phone: Invalid phone number')).toEqual(['iin', 'phone']);
  });

  it('keeps the top-level name of a nested path and drops repeats', () => {
    expect(validationFields('place.x: bad; place: Too big')).toEqual(['place']);
  });

  it('returns nothing for a message without fields', () => {
    expect(validationFields('Invalid input')).toEqual([]);
    expect(validationFields('')).toEqual([]);
  });
});
