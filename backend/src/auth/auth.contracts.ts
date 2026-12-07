import { z } from 'zod';
import { isValidIin, normalizeIin } from '../common/identity/iin.js';
import { normalizePhone } from '../common/identity/identity-crypto.js';
import type {
  LoginRequest,
  RegisterStudentRequest,
  ResendOtpRequest,
  VerifyOtpRequest,
} from './auth.types.js';

export { userRoles } from './auth.types.js';
export type {
  ApiErrorBody,
  LoginRequest,
  MeResponse,
  OtpSentResponse,
  RegisterStudentRequest,
  ResendOtpRequest,
  SessionResponse,
  StudentRegisteredResponse,
  UserRoleName,
  VerifyOtpRequest,
} from './auth.types.js';

// Request and response shapes for student registration (UC-1).
// One place for both sides: the server validates with these schemas,
// the typed API client will reuse the same types.

// IIN and phone rules, reused by the award form (UC-2).
export const iinSchema = z
  .string()
  .max(32)
  .transform(normalizeIin)
  .refine(isValidIin, { message: 'Invalid IIN' });

export const phoneSchema = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: 'Invalid phone number' });
      return z.NEVER;
    }
    return normalized;
  });

// Password rules for a new account (student or organization staff).
export const newPasswordSchema = z.string().min(8).max(128);

// Staff email login: trimmed and lower-cased, so one email is one account (FR-25).
export const staffLoginSchema = z.string().trim().toLowerCase().max(255).pipe(z.email());

export const registerStudentSchema = z.object({
  iin: iinSchema,
  fullName: z.string().trim().min(1).max(255),
  phone: phoneSchema,
  password: newPasswordSchema,
  locale: z.enum(['kk', 'ru']).default('ru'),
  // Missing, false or any other value is a 422; the time of consent is set by the server.
  consent: z.literal(true, { message: 'Consent is required' }),
});

export const verifyOtpSchema = z.object({
  otpId: z.uuid(),
  code: z.string().regex(/^\d{6}$/, { message: 'Code must be 6 digits' }),
});

export const resendOtpSchema = z.object({
  otpId: z.uuid(),
});

// FR-25: a student signs in with phone + password, staff (organization, admin) with email + password.
const loginPassword = z.string().min(1).max(128);

export const loginSchema = z.union([
  z.object({ phone: phoneSchema, password: loginPassword }),
  z.object({ login: staffLoginSchema, password: loginPassword }),
]);

/** The register body after validation: IIN and phone normalized, locale filled in. */
export type RegisterStudentInput = z.output<typeof registerStudentSchema>;

/** The login body after validation: phone normalized, login trimmed and lower-cased. */
export type LoginInput = z.output<typeof loginSchema>;

// The plain request types in auth.types.ts must accept exactly what the schemas accept.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const loginRequestMatchesSchema: Same<LoginRequest, z.input<typeof loginSchema>> = true;
const registerRequestMatchesSchema: Same<
  RegisterStudentRequest,
  z.input<typeof registerStudentSchema>
> = true;
const verifyRequestMatchesSchema: Same<VerifyOtpRequest, z.input<typeof verifyOtpSchema>> = true;
const resendRequestMatchesSchema: Same<ResendOtpRequest, z.input<typeof resendOtpSchema>> = true;
void loginRequestMatchesSchema;
void registerRequestMatchesSchema;
void verifyRequestMatchesSchema;
void resendRequestMatchesSchema;
