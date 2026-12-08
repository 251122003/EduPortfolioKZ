/**
 * A DATE column (event_date, registration_deadline) as YYYY-MM-DD.
 * Prisma gives such a column as midnight UTC, so the UTC day is the stored day.
 */
export function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}
