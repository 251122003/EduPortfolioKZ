import { z } from 'zod';
import {
  type CreateFactRequest,
  factThemes,
  type UpdateFactRequest,
} from '../facts/facts.types.js';

export type {
  AdminFact,
  AdminFactsResponse,
  CreateFactRequest,
  FactThemeName,
  UpdateFactRequest,
} from '../facts/facts.types.js';

// Schemas of the admin fact endpoints (BE-34). A failed check is 422 VALIDATION_ERROR.

export const factIdParamsSchema = z.object({
  id: z.uuid(),
});

/** Only https links: the home page opens the source in a new tab. */
const httpsUrl = z
  .string()
  .trim()
  .max(2048)
  .pipe(z.url({ protocol: /^https$/, normalize: false }));

const factFields = {
  textRu: z.string().trim().min(1).max(500),
  textKk: z.string().trim().min(1).max(500),
  sourceName: z.string().trim().min(1).max(100),
  sourceUrl: httpsUrl,
  theme: z.enum(factThemes),
  active: z.boolean(),
};

export const createFactSchema = z.object({
  ...factFields,
  active: factFields.active.optional(),
});

export const updateFactSchema = z
  .object({
    textRu: factFields.textRu.optional(),
    textKk: factFields.textKk.optional(),
    sourceName: factFields.sourceName.optional(),
    sourceUrl: factFields.sourceUrl.optional(),
    theme: factFields.theme.optional(),
    active: factFields.active.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Nothing to update',
  });

export type FactIdParams = z.output<typeof factIdParamsSchema>;

export type CreateFactInput = z.output<typeof createFactSchema>;

export type UpdateFactInput = z.output<typeof updateFactSchema>;

// The plain request types must accept exactly what the schemas accept.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const createMatchesSchema: Same<CreateFactRequest, z.input<typeof createFactSchema>> = true;
const updateMatchesSchema: Same<UpdateFactRequest, z.input<typeof updateFactSchema>> = true;
void createMatchesSchema;
void updateMatchesSchema;
