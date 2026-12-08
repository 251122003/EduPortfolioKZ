import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as factsApi from '../../api/facts';
import { ApiError } from '../../api/http';
import { useLanguageStore } from '../../stores/languageStore';
import { makePublicFact } from '../../test/facts';
import { FactOfWeek } from './FactOfWeek';

vi.mock('../../api/facts', () => ({
  getCurrentFact: vi.fn(),
}));

describe('FactOfWeek', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
  });

  it('shows the title, the Russian text, the theme and the source link opening in a new tab', async () => {
    vi.mocked(factsApi.getCurrentFact).mockResolvedValue(makePublicFact());
    render(<FactOfWeek />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Знаете ли вы?' })).toBeInTheDocument();
    expect(screen.getByText('Луи Брайль придумал шрифт для незрячих в 1824 году.')).toBeInTheDocument();
    expect(screen.getByText('История')).toBeInTheDocument();
    expect(screen.getByText('Источник:', { exact: false })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Britannica Kids/ });
    expect(link).toHaveAttribute('href', 'https://kids.britannica.com/students/article/Braille/273326');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('switches the text and titles to Kazakh with the language', async () => {
    vi.mocked(factsApi.getCurrentFact).mockResolvedValue(makePublicFact({ theme: 'science' }));
    render(<FactOfWeek />);
    await screen.findByText('Наука');

    act(() => useLanguageStore.setState({ language: 'kk' }));
    expect(screen.getByRole('heading', { name: 'Білесіз бе?' })).toBeInTheDocument();
    expect(screen.getByText('Луи Брайль зағип жандарға арналған жазуды 1824 жылы ойлап тапты.')).toBeInTheDocument();
    expect(screen.getByText('Ғылым')).toBeInTheDocument();
    expect(screen.getByText('Дереккөз:', { exact: false })).toBeInTheDocument();
  });

  it('renders nothing when there is no fact (204)', async () => {
    vi.mocked(factsApi.getCurrentFact).mockResolvedValue(undefined);
    const { container } = render(<FactOfWeek />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(factsApi.getCurrentFact).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the request fails', async () => {
    vi.mocked(factsApi.getCurrentFact).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Network error'));
    const { container } = render(<FactOfWeek />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('shows text as plain text, never as HTML', async () => {
    vi.mocked(factsApi.getCurrentFact).mockResolvedValue(makePublicFact({ textRu: '<b>жирный</b>' }));
    render(<FactOfWeek />);
    expect(await screen.findByText('<b>жирный</b>')).toBeInTheDocument();
  });
});
