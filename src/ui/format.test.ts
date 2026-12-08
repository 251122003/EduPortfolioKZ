import { afterEach, describe, expect, it } from 'vitest';
import { useLanguageStore } from '../stores/languageStore';
import { awardTitle, formatDate, formatTimestampDate, initialsOf } from './format';

describe('format', () => {
  afterEach(() => {
    useLanguageStore.setState({ language: 'ru' });
  });

  it.each(['ru', 'kk'] as const)('formats a date as DD.MM.YYYY in %s', (language) => {
    useLanguageStore.setState({ language });

    expect(formatDate('2026-12-07')).toBe('07.12.2026');
    expect(formatDate('2027-01-01')).toBe('01.01.2027');
  });

  it('takes the UTC day of a timestamp', () => {
    expect(formatTimestampDate('2026-12-31T23:30:00Z')).toBe('31.12.2026');
  });

  it('takes the initials of the first two words that have a letter or digit', () => {
    expect(initialsOf('Demo Olympiad Center')).toBe('DO');
    expect(initialsOf('школа  № 1 «Болашақ»')).toBe('Ш1');
    expect(initialsOf('«Ақбота»')).toBe('А');
    expect(initialsOf('   ')).toBe('');
  });

  it('builds the award title in the current language', () => {
    expect(awardTitle({ type: 'diploma', place: 1 })).toBe('Диплом · 1 место');

    useLanguageStore.setState({ language: 'kk' });

    expect(awardTitle({ type: 'diploma', place: 1 })).toBe('Диплом · 1 орын');
    expect(awardTitle({ type: 'certificate', place: null })).toBe('Сертификат');
  });
});
