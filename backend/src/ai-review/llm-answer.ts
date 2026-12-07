import { z } from 'zod';

const llmAnswerSchema = z.object({
  score: z.number().min(0).max(1),
  reasons: z.array(z.string().trim().min(1).max(200)).max(5),
});

export type LlmAnswer = z.infer<typeof llmAnswerSchema>;

/** A model answer at or above this score is an anomaly by itself. */
export const LLM_FLAG_THRESHOLD = 0.5;

/** The validated answer, or null when the model returned anything else (UC-5 A2). */
export function parseLlmAnswer(raw: unknown): LlmAnswer | null {
  const parsed = llmAnswerSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
