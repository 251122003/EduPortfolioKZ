import { getT } from '../i18n';
import { type Language, useLanguageStore } from '../stores/languageStore';
import type { StudentAward } from '../types/api';

const dateLocale: Record<Language, string> = { ru: 'ru-RU', kk: 'kk-KZ' };

/**
 * YYYY-MM-DD to the date of the current language (DD.MM.YYYY in both ru-RU and kk-KZ).
 * The day is built and printed in UTC, so the user's time zone cannot shift it.
 */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const format = new Intl.DateTimeFormat(dateLocale[useLanguageStore.getState().language], {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return format.format(Date.UTC(year, month - 1, day));
}

/** ISO 8601 timestamp to the date of its UTC day, without time zones. */
export function formatTimestampDate(timestamp: string): string {
  return formatDate(timestamp.slice(0, 10));
}

/** First letter or digit of a word, upper-cased; '' when the word has none (e.g. "№" or "«"). */
function firstLetter(word: string): string {
  return (/[\p{L}\p{N}]/u.exec(word)?.[0] ?? '').toUpperCase();
}

/** Up to two letters for an avatar: the first letters of the first two words that have one. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map(firstLetter)
    .filter((letter) => letter !== '')
    .slice(0, 2)
    .join('');
}

/** "Диплом · 1 место", or only the type when there is no place. */
export function awardTitle(award: Pick<StudentAward, 'type' | 'place'>): string {
  const t = getT();
  const type = t.awards.type[award.type];
  return award.place === null ? type : `${type} · ${t.awards.place(award.place)}`;
}
