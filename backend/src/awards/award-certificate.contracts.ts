import { z } from 'zod';

// Request schemas of GET /me/awards/:id/certificate.pdf (BE-33).

export const awardIdParamsSchema = z.object({
  id: z.uuid(),
});

export const certificateQuerySchema = z.object({
  lang: z.enum(['ru', 'kk']).default('ru'),
});

export type AwardIdParams = z.output<typeof awardIdParamsSchema>;
export type CertificateQuery = z.output<typeof certificateQuerySchema>;
export type CertificateLanguage = CertificateQuery['lang'];
