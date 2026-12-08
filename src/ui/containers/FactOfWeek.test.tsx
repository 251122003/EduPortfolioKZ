import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as factsApi from '../../api/facts';
import { ApiError } from '../../api/http';
import { useLanguageStore } from '../../stores/languageStore';
import { makePublicFact } from '../../test/facts';
import type { PublicFact } from '../../types/api';
import { FactOfWeek } from './FactOfWeek';

vi.mock('../../api/facts', () => ({
  getFacts: vi.fn(),
}));

const three: PublicFact[] = [
  makePublicFact({ textRu: 'Первый', textKk: 'Бірінші', theme: 'history' }),
  makePublicFact({ textRu: 'Второй', textKk: 'Екінші', theme: 'science' }),
  makePublicFact({ textRu: 'Третий', textKk: 'Үшінші', theme: 'books' }),
];

function current(): HTMLElement {
  return screen.getByTestId('fact-current');
}

async function renderFacts(facts: PublicFact[], currentIndex = 0): Promise<void> {
  vi.mocked(factsApi.getFacts).mockResolvedValue({ facts, currentIndex });
  render(<FactOfWeek />);
  await screen.findByRole('heading', { level: 2 });
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('FactOfWeek', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
  });

  it('shows the title, the Russian text, the theme and the source link opening in a new tab', async () => {
    await renderFacts([makePublicFact()]);

    expect(screen.getByRole('heading', { level: 2, name: 'Знаете ли вы?' })).toBeInTheDocument();
    expect(within(current()).getByText('Луи Брайль придумал шрифт для незрячих в 1824 году.')).toBeInTheDocument();
    expect(screen.getByText('История')).toBeInTheDocument();
    expect(screen.getByText('Источник:', { exact: false })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Britannica Kids/ });
    expect(link).toHaveAttribute('href', 'https://kids.britannica.com/students/article/Braille/273326');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('has no arrows and no counter when there is only one fact', async () => {
    await renderFacts([makePublicFact()]);
    expect(screen.queryByRole('button', { name: 'Предыдущий факт' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Следующий факт' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d+ из \d+$/)).not.toBeInTheDocument();
  });

  it('starts with the fact of the week and shows «N из M»', async () => {
    await renderFacts(three, 1);
    expect(current()).toHaveTextContent('Второй');
    expect(screen.getByText('2 из 3')).toBeInTheDocument();
    // Only the current fact is visible to assistive tech; its link is the only one in the role tree.
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('browses with the arrows in a circle', async () => {
    await renderFacts(three, 2);
    const next = screen.getByRole('button', { name: 'Следующий факт' });
    const prev = screen.getByRole('button', { name: 'Предыдущий факт' });

    fireEvent.click(next);
    expect(current()).toHaveTextContent('Первый');
    expect(screen.getByText('1 из 3')).toBeInTheDocument();

    fireEvent.click(prev);
    expect(current()).toHaveTextContent('Третий');
    fireEvent.click(prev);
    expect(current()).toHaveTextContent('Второй');
    expect(screen.getByText('2 из 3')).toBeInTheDocument();
  });

  it('browses with ← and → while focus is inside the block', async () => {
    await renderFacts(three, 0);
    const next = screen.getByRole('button', { name: 'Следующий факт' });
    next.focus();

    fireEvent.keyDown(next, { key: 'ArrowLeft' });
    expect(current()).toHaveTextContent('Третий');
    fireEvent.keyDown(next, { key: 'ArrowRight' });
    fireEvent.keyDown(next, { key: 'ArrowRight' });
    expect(current()).toHaveTextContent('Второй');
    fireEvent.keyDown(next, { key: 'Enter' });
    expect(current()).toHaveTextContent('Второй');
  });

  it('keeps every fact in the layout so the height does not jump', async () => {
    await renderFacts(three, 0);
    expect(screen.getByText('Второй').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('Третий').closest('[inert]')).not.toBeNull();
    expect(screen.getByText('Первый').closest('[aria-hidden="true"]')).toBeNull();
  });

  it('switches the text and titles to Kazakh with the language', async () => {
    await renderFacts([makePublicFact({ theme: 'science' }), ...three], 0);

    act(() => useLanguageStore.setState({ language: 'kk' }));
    expect(screen.getByRole('heading', { name: 'Білесіз бе?' })).toBeInTheDocument();
    expect(current()).toHaveTextContent('Луи Брайль зағип жандарға арналған жазуды 1824 жылы ойлап тапты.');
    expect(within(current()).getByText('Дереккөз:', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Келесі дерек' })).toBeInTheDocument();
    expect(screen.getByText('4 ішінен 1')).toBeInTheDocument();
  });

  it('renders nothing when there is no active fact', async () => {
    vi.mocked(factsApi.getFacts).mockResolvedValue({ facts: [], currentIndex: 0 });
    const { container } = render(<FactOfWeek />);
    await settle();
    expect(factsApi.getFacts).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the request fails', async () => {
    vi.mocked(factsApi.getFacts).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Network error'));
    const { container } = render(<FactOfWeek />);
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it('shows text as plain text, never as HTML', async () => {
    await renderFacts([makePublicFact({ textRu: '<b>жирный</b>' })]);
    expect(screen.getByText('<b>жирный</b>')).toBeInTheDocument();
  });
});
