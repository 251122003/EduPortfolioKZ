import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useLanguageStore } from '../../stores/languageStore';
import { FaqSection } from './FaqSection';

/** The details element of a question, found by the visible summary text. */
function questionDetails(question: string): HTMLDetailsElement {
  const details = screen.getByText(question).closest('details');
  if (details === null) throw new Error(`No details for ${question}`);
  return details;
}

describe('FaqSection', () => {
  afterEach(() => {
    useLanguageStore.setState({ language: 'ru' });
  });

  it('lists six questions, closed until one is clicked (ru)', () => {
    useLanguageStore.setState({ language: 'ru' });
    render(<FaqSection />);

    const section = screen.getByRole('region', { name: 'Частые вопросы' });
    expect(section.querySelectorAll('details')).toHaveLength(6);

    const details = questionDetails('Что видно по ссылке?');
    expect(details.open).toBe(false);
    fireEvent.click(screen.getByText('Что видно по ссылке?'));
    expect(details.open).toBe(true);
    expect(screen.getByText(/ИИН и телефон по ссылке не видны/)).toBeVisible();
  });

  it('opens a question in Kazakh', () => {
    useLanguageStore.setState({ language: 'kk' });
    render(<FaqSection />);

    expect(screen.getByRole('heading', { level: 2, name: 'Жиі қойылатын сұрақтар' })).toBeInTheDocument();
    const details = questionDetails('ЖОО дипломды қалай тексереді?');
    fireEvent.click(screen.getByText('ЖОО дипломды қалай тексереді?'));
    expect(details.open).toBe(true);
  });
});
