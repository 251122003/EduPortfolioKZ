import { afterEach, describe, expect, it } from 'vitest';
import { useLanguageStore } from '../stores/languageStore';
import { errorText, getT, subjectText } from './index';

describe('current language', () => {
  afterEach(() => {
    useLanguageStore.setState({ language: 'ru' });
  });

  it('gives Kazakh texts after the language is switched', () => {
    useLanguageStore.setState({ language: 'kk' });

    expect(getT().nav.login).toBe('Кіру');
    expect(errorText('INVALID_CREDENTIALS')).toBe('Логин немесе құпиясөз қате');
    expect(errorText('SOMETHING_NEW')).toBe('Бірдеңе дұрыс болмады. Қайта көріңіз');
    expect(subjectText('mathematics')).toBe('Математика');
    expect(subjectText('robotics')).toBe('robotics');
  });
});

describe('errorText', () => {
  it('returns the text for a known code', () => {
    expect(errorText('INVALID_CREDENTIALS')).toBe('Неверный логин или пароль');
  });

  it('falls back to the generic text for an unknown code', () => {
    expect(errorText('SOMETHING_NEW')).toBe('Что-то пошло не так. Попробуйте ещё раз');
    expect(errorText('toString')).toBe('Что-то пошло не так. Попробуйте ещё раз');
  });
});

describe('subjectText', () => {
  it.each([
    ['mathematics', 'Математика'],
    ['physics', 'Физика'],
    ['chemistry', 'Химия'],
  ])('translates %s', (code, name) => {
    expect(subjectText(code)).toBe(name);
  });

  it('shows an unknown code as it is', () => {
    expect(subjectText('robotics')).toBe('robotics');
    expect(subjectText('toString')).toBe('toString');
  });
});
