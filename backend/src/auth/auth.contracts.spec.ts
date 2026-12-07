import { UnprocessableEntityException } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  createRegisterStudentSchema,
  loginSchema,
  resendOtpSchema,
  verifyOtpSchema,
} from './auth.contracts.js';

// Synthetic IIN with a valid check digit: born 2008-03-15.
const valid = {
  iin: '080315 600016',
  fullName: '  Сейтқали Аружан ',
  phone: '8 (701) 000-00-01',
  password: 'Correct-Horse-1',
  consent: true,
};

// The age is counted on a fixed day, so the tests do not depend on the real clock.
const TODAY = new Date('2026-12-07T10:00:00Z');

describe('registerStudentSchema', () => {
  const pipe = new ZodValidationPipe(createRegisterStudentSchema(() => TODAY));

  it('normalizes IIN, phone and name and fills the default locale', () => {
    expect(pipe.transform(valid)).toEqual({
      iin: '080315600016',
      fullName: 'Сейтқали Аружан',
      phone: '+77010000001',
      password: 'Correct-Horse-1',
      locale: 'ru',
      consent: true,
      guardian: null,
    });
  });

  it.each([
    ['missing', undefined],
    ['false', false],
    ['the string "true"', 'true'],
    ['a number', 1],
  ])('answers 422 VALIDATION_ERROR when consent is %s', (_reason, consent) => {
    try {
      pipe.transform({ ...valid, consent });
      expect.unreachable();
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect((error as UnprocessableEntityException).getResponse()).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'consent: Consent is required',
      });
    }
  });

  it.each([
    ['wrong check digit', { iin: '080315600017' }],
    ['impossible birth date', { iin: '081315600016' }],
    ['not 12 digits', { iin: '12345' }],
    ['not a Kazakhstan mobile', { phone: '+1 202 555 0100' }],
    ['short password', { password: 'short' }],
    ['long password', { password: 'x'.repeat(129) }],
    ['empty name', { fullName: '   ' }],
    ['unknown locale', { locale: 'en' }],
  ])('answers 422 for %s', (_reason, change) => {
    expect(() => pipe.transform({ ...valid, ...change })).toThrow(UnprocessableEntityException);
  });

  it('never echoes the IIN in the error message', () => {
    try {
      pipe.transform({ ...valid, iin: '080315600017' });
      expect.unreachable();
    } catch (error: unknown) {
      const body = (error as UnprocessableEntityException).getResponse();
      expect(JSON.stringify(body)).not.toContain('080315600017');
      expect(body).toMatchObject({ code: 'VALIDATION_ERROR', message: 'iin: Invalid IIN' });
    }
  });

  it('accepts 8 and 128 character passwords', () => {
    expect(() => pipe.transform({ ...valid, password: 'x'.repeat(8) })).not.toThrow();
    expect(() => pipe.transform({ ...valid, password: 'x'.repeat(128) })).not.toThrow();
  });
});

describe('registerStudentSchema: guardian consent (FR-11)', () => {
  const pipe = new ZodValidationPipe(createRegisterStudentSchema(() => TODAY));
  // Synthetic IIN, born 2010-01-01: 16 years old on TODAY.
  const minor = { ...valid, iin: '100101500012' };
  const guardianFields = {
    guardianFullName: '  Сейтқали Мөлдір ',
    guardianRelation: 'mother',
    guardianConsent: true,
  };

  function rejection(body: unknown): unknown {
    try {
      pipe.transform(body);
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      return (error as UnprocessableEntityException).getResponse();
    }
    return expect.unreachable();
  }

  it('answers 422 for a minor without guardian fields, naming every field', () => {
    expect(rejection(minor)).toEqual({
      code: 'VALIDATION_ERROR',
      message:
        'guardianFullName: Guardian full name is required; ' +
        'guardianRelation: Guardian relation is required; ' +
        'guardianConsent: Guardian consent is required',
    });
  });

  it.each([
    ['without guardianConsent', { guardianConsent: undefined }],
    ['with guardianConsent false', { guardianConsent: false }],
    ['with guardianConsent "true"', { guardianConsent: 'true' }],
    ['without guardianFullName', { guardianFullName: undefined }],
    ['with an empty guardianFullName', { guardianFullName: '   ' }],
    ['without guardianRelation', { guardianRelation: undefined }],
    ['with an unknown guardianRelation', { guardianRelation: 'neighbour' }],
  ])('answers 422 for a minor %s', (_reason, change) => {
    expect(rejection({ ...minor, ...guardianFields, ...change })).toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('accepts a minor with guardian fields and folds them into guardian', () => {
    const result = pipe.transform({ ...minor, ...guardianFields });
    expect(result.guardian).toEqual({ fullName: 'Сейтқали Мөлдір', relation: 'mother' });
    expect(result).not.toHaveProperty('guardianFullName');
    expect(result).not.toHaveProperty('guardianConsent');
  });

  it('ignores a client flag about age: only the IIN decides', () => {
    expect(rejection({ ...minor, isMinor: false, adult: true })).toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('accepts an adult without guardian fields', () => {
    expect(pipe.transform(valid).guardian).toBeNull();
  });

  it('drops guardian fields sent for an adult', () => {
    const result = pipe.transform({ ...valid, ...guardianFields });
    expect(result.guardian).toBeNull();
    expect(JSON.stringify(result)).not.toContain('Мөлдір');
  });

  it('counts the age on the given day: the 18th birthday is the first adult day', () => {
    // valid.iin: born 2008-03-15.
    const dayBefore = new ZodValidationPipe(
      createRegisterStudentSchema(() => new Date('2026-03-14T23:59:59Z')),
    );
    const birthday = new ZodValidationPipe(
      createRegisterStudentSchema(() => new Date('2026-03-15T00:00:00Z')),
    );
    expect(() => dayBefore.transform(valid)).toThrow(UnprocessableEntityException);
    expect(birthday.transform(valid).guardian).toBeNull();
  });

  it('never echoes the guardian name in the error message', () => {
    const body = rejection({ ...minor, ...guardianFields, guardianRelation: 'x' });
    expect(JSON.stringify(body)).not.toContain('Мөлдір');
  });
});

describe('verifyOtpSchema and resendOtpSchema', () => {
  const otpId = '0190a000-0000-7000-8000-000000000001';

  it('accepts a uuid and 6 digits', () => {
    expect(verifyOtpSchema.parse({ otpId, code: '012345' })).toEqual({ otpId, code: '012345' });
    expect(resendOtpSchema.parse({ otpId })).toEqual({ otpId });
  });

  it.each(['12345', '1234567', 'abcdef'])('rejects code %s', (code) => {
    expect(verifyOtpSchema.safeParse({ otpId, code }).success).toBe(false);
  });

  it('rejects an otpId that is not a uuid', () => {
    expect(verifyOtpSchema.safeParse({ otpId: '1', code: '123456' }).success).toBe(false);
    expect(resendOtpSchema.safeParse({ otpId: '1' }).success).toBe(false);
  });
});

describe('loginSchema', () => {
  const pipe = new ZodValidationPipe(loginSchema);

  it('normalizes a student phone', () => {
    expect(pipe.transform({ phone: '8 (701) 000-00-01', password: 'x' })).toEqual({
      phone: '+77010000001',
      password: 'x',
    });
  });

  it('trims and lower-cases a staff email', () => {
    expect(pipe.transform({ login: '  Org@EduPortfolio.TEST ', password: 'x' })).toEqual({
      login: 'org@eduportfolio.test',
      password: 'x',
    });
  });

  it.each([
    ['no phone and no login', { password: 'x' }],
    ['not a Kazakhstan mobile', { phone: '+1 202 555 0100', password: 'x' }],
    ['not an email', { login: 'org', password: 'x' }],
    ['empty password', { login: 'org@eduportfolio.test', password: '' }],
    ['long password', { login: 'org@eduportfolio.test', password: 'x'.repeat(129) }],
  ])('answers 422 for %s', (_reason, body) => {
    expect(() => pipe.transform(body)).toThrow(UnprocessableEntityException);
  });

  it('never echoes the phone or the password in the error message', () => {
    try {
      pipe.transform({ phone: '+1 202 555 0100', password: 'Secret-Password' });
      expect.unreachable();
    } catch (error: unknown) {
      const body = JSON.stringify((error as UnprocessableEntityException).getResponse());
      expect(body).not.toContain('202 555');
      expect(body).not.toContain('Secret-Password');
    }
  });
});
