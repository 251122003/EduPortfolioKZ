import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeAward } from '../../test/awards';
import { AwardCard } from './AwardCard';

/** Value shown under a label of the details list. */
function detail(label: string): HTMLElement {
  const term = screen.getByText(label, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`no value for ${label}`);
  return value;
}

describe('AwardCard', () => {
  it('shows type, place and all details', () => {
    render(<AwardCard award={makeAward()} />);

    const card = screen.getByRole('article', { name: 'Диплом · 1 место' });
    expect(within(card).getByText('Действителен')).toBeInTheDocument();
    expect(detail('Предмет')).toHaveTextContent('Математика');
    expect(detail('Событие')).toHaveTextContent('Городская олимпиада');
    expect(detail('Уровень')).toHaveTextContent('Областной');
    expect(detail('Организация')).toHaveTextContent('Школа № 1');
    expect(detail('Дата')).toHaveTextContent('15.03.2025');
    expect(detail('Номер документа')).toHaveTextContent('DOC-2025-001');
    expect(detail('Номер документа')).toHaveClass('font-mono');
    expect(screen.queryByText('Причина отзыва')).not.toBeInTheDocument();
  });

  it('shows an unknown subject code as it is', () => {
    render(<AwardCard award={makeAward({ event: { ...makeAward().event, subject: 'robotics' } })} />);

    expect(detail('Предмет')).toHaveTextContent('robotics');
  });

  it('shows only the type when there is no place', () => {
    render(<AwardCard award={makeAward({ type: 'certificate', place: null })} />);

    expect(screen.getByRole('heading', { name: 'Сертификат' })).toBeInTheDocument();
  });

  it.each([
    ['active', 'Действителен', 'text-green-800'],
    ['corrected', 'Исправлен', 'text-yellow-900'],
    ['revoked', 'Отозван', 'text-red-800'],
  ] as const)('shows status %s as text and color', (status, text, color) => {
    render(<AwardCard award={makeAward({ status })} />);

    expect(screen.getByText(text).closest('p')).toHaveClass(color);
  });

  it('mutes a revoked award and shows the reason', () => {
    render(<AwardCard award={makeAward({ status: 'revoked', revokeReason: 'Ошибка в данных' })} />);

    expect(screen.getByRole('article')).toHaveClass('text-ink/60');
    expect(detail('Причина отзыва')).toHaveTextContent('Ошибка в данных');
  });

  it('shows no reason line for a revoked award without a reason', () => {
    render(<AwardCard award={makeAward({ status: 'revoked', revokeReason: null })} />);

    expect(screen.queryByText('Причина отзыва')).not.toBeInTheDocument();
  });
});
