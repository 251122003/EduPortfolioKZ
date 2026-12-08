import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makeAward } from '../../test/awards';
import type { StudentAward } from '../../types/api';
import { AwardCard } from './AwardCard';

/** The card links to the organization page, so it needs a router. */
function renderCard(award: StudentAward): void {
  render(
    <MemoryRouter>
      <AwardCard award={award} />
    </MemoryRouter>,
  );
}

/** Value shown under a label of the details list. */
function detail(label: string): HTMLElement {
  const term = screen.getByText(label, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`no value for ${label}`);
  return value;
}

describe('AwardCard', () => {
  it('shows type, place and all details', () => {
    renderCard(makeAward());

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

  it('links the name of a verified organization to its public page (FE-28)', () => {
    renderCard(makeAward({ organization: { id: 'org-7', name: 'Школа № 1', status: 'verified' } }));

    const link = within(detail('Организация')).getByRole('link', { name: 'Школа № 1' });
    expect(link).toHaveAttribute('href', '/organizations/org-7');
  });

  it.each(['pending', 'rejected', 'suspended'] as const)(
    'shows the name of a %s organization without a link',
    (status) => {
      renderCard(makeAward({ organization: { id: 'org-7', name: 'Школа № 1', status } }));

      expect(detail('Организация')).toHaveTextContent('Школа № 1');
      expect(within(detail('Организация')).queryByRole('link')).not.toBeInTheDocument();
    },
  );

  it('shows an unknown subject code as it is', () => {
    renderCard(makeAward({ event: { ...makeAward().event, subject: 'robotics' } }));

    expect(detail('Предмет')).toHaveTextContent('robotics');
  });

  it('shows only the type when there is no place', () => {
    renderCard(makeAward({ type: 'certificate', place: null }));

    expect(screen.getByRole('heading', { name: 'Сертификат' })).toBeInTheDocument();
  });

  it.each([
    ['active', 'Действителен', 'text-green-800'],
    ['corrected', 'Исправлен', 'text-yellow-900'],
    ['revoked', 'Отозван', 'text-red-800'],
  ] as const)('shows status %s as text and color', (status, text, color) => {
    renderCard(makeAward({ status }));

    expect(screen.getByText(text).closest('p')).toHaveClass(color);
  });

  it('mutes a revoked award and shows the reason', () => {
    renderCard(makeAward({ status: 'revoked', revokeReason: 'Ошибка в данных' }));

    expect(screen.getByRole('article')).toHaveClass('text-ink/60');
    expect(detail('Причина отзыва')).toHaveTextContent('Ошибка в данных');
  });

  it('shows no reason line for a revoked award without a reason', () => {
    renderCard(makeAward({ status: 'revoked', revokeReason: null }));

    expect(screen.queryByText('Причина отзыва')).not.toBeInTheDocument();
  });
});
