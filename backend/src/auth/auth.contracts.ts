import { z } from 'zod';
import { isMinor, isValidIin, normalizeIin } from '../common/identity/iin.js';
import { normalizePhone } from '../common/identity/identity-crypto.js';
import {
  guardianRelations,
  type GuardianRelation,
  type LoginRequest,
  type RegisterStudentRequest,
  type ResendOtpRequest,
  type VerifyOtpRequest,
} from './auth.types.js';

export { guardianRelations, userRoles } from './auth.types.js';
export type {
  ApiErrorBody,
  GuardianRelation,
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

const guardianConsentRequired = 'Guardian consent is required';

// The body as the client sends it. Guardian fields are optional here; whether they are
// required depends on the age, which only the server decides (from the IIN, FR-11).
const registerStudentBodySchema = z.object({
  iin: iinSchema,
  fullName: z.string().trim().min(1).max(255),
  phone: phoneSchema,
  password: newPasswordSchema,
  locale: z.enum(['kk', 'ru']).default('ru'),
  // Missing, false or any other value is a 422; the time of consent is set by the server.
  consent: z.literal(true, { message: 'Consent is required' }),
  guardianFullName: z.string().trim().min(1).max(255).optional(),
  guardianRelation: z.enum(guardianRelations).optional(),
  guardianConsent: z.literal(true, { message: guardianConsentRequired }).optional(),
});

/** The declared guardian consent of a student under 18 (UC-1 A6). */
export interface GuardianDeclaration {
  fullName: string;
  relation: GuardianRelation;
}

/**
 * The register body after validation: IIN and phone normalized, locale filled in, and the
 * three guardian fields folded into `guardian`: set for a student under 18, null for an adult.
 */
export type RegisterStudentInput = Omit<
  z.output<typeof registerStudentBodySchema>,
  'guardianFullName' | 'guardianRelation' | 'guardianConsent'
> & { guardian: GuardianDeclaration | null };

/**
 * POST /auth/register/student schema. `now` is the day the age is counted on; tests pass a fixed date.
 * Under 18 the guardian fields are required (422 VALIDATION_ERROR, so no SMS is sent).
 * For an adult they are dropped, never stored: the client may count the age differently
 * on a birthday (time zone), and a 422 there would block an honest user.
 */
export function createRegisterStudentSchema(
  now: () => Date,
): z.ZodType<RegisterStudentInput, RegisterStudentRequest> {
  return registerStudentBodySchema.transform((body, ctx): RegisterStudentInput => {
    const { guardianFullName, guardianRelation, guardianConsent, ...rest } = body;
    if (!isMinor(rest.iin, now())) {
      return { ...rest, guardian: null };
    }
    // Messages name the field only, never the value.
    if (guardianFullName === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['guardianFullName'],
        message: 'Guardian full name is required',
      });
    }
    if (guardianRelation === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['guardianRelation'],
        message: 'Guardian relation is required',
      });
    }
    if (guardianConsent !== true) {
      ctx.addIssue({ code: 'custom', path: ['guardianConsent'], message: guardianConsentRequired });
    }
    if (guardianFullName === undefined || guardianRelation === undefined || !guardianConsent) {
      return z.NEVER;
    }
    return { ...rest, guardian: { fullName: guardianFullName, relation: guardianRelation } };
  });
}

export const registerStudentSchema = createRegisterStudentSchema(() => new Date());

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

/** The login body after validation: phone normalized, login trimmed and lower-cased. */
export type LoginInput = z.output<typeof loginSchema>;

// The plain request types in auth.types.ts must accept exactly what the schemas accept.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const loginRequestMatchesSchema: Same<LoginRequest, z.input<typeof loginSchema>> = true;
const registerRequestMatchesSchema: Same<
  RegisterStudentRequest,
  z.input<typeof registerStudentBodySchema>
> = true;
const verifyRequestMatchesSchema: Same<VerifyOtpRequest, z.input<typeof verifyOtpSchema>> = true;
const resendRequestMatchesSchema: Same<ResendOtpRequest, z.input<typeof resendOtpSchema>> = true;
void loginRequestMatchesSchema;
void registerRequestMatchesSchema;
void verifyRequestMatchesSchema;
void resendRequestMatchesSchema;
