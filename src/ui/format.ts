import { t } from '../i18n';
import type { StudentAward } from '../types/api';

/** YYYY-MM-DD to DD.MM.YYYY. Splits the string instead of using Date, so time zones cannot shift the day. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}.${month}.${year}`;
}

/** ISO 8601 timestamp to DD.MM.YYYY of its UTC day, without Date and time zones. */
export function formatTimestampDate(timestamp: string): string {
  return formatDate(timestamp.slice(0, 10));
}

/** "Диплом · 1 место", or only the type when there is no place. */
export function awardTitle(award: Pick<StudentAward, 'type' | 'place'>): string {
  const type = t.awards.type[award.type];
  return award.place === null ? type : `${type} · ${t.awards.place(award.place)}`;
}
