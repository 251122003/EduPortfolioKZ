import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as aiFlagsApi from '../../api/adminAiFlags';
import { ApiError } from '../../api/http';
import { useAdminAiFlagsStore } from '../../stores/adminAiFlagsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { makeAiFlag } from '../../test/admin';
import { AdminAiFlagsContainer } from './AdminAiFlagsContainer';

vi.mock('../../api/adminAiFlags', () => ({
  getAdminAiFlags: vi.fn(),
  updateAiFlagStatus: vi.fn(),
}));

const award = makeAiFlag().award;
const open = makeAiFlag({
  id: 'f1',
  score: 0.9,
  model: 'mock',
  reasons: [
    { source: 'rule', code: 'DUPLICATE_DOCUMENT_NUMBER' },
    { source: 'rule', code: 'MANY_AWARDS_FOR_EVENT' },
    { source: 'llm', code: 'LLM_ASSESSMENT', details: ['<b>number reused</b>'] },
  ],
});
const confirmed = makeAiFlag({
  id: 'f2',
  status: 'confirmed',
  award: { ...award, documentNumber: 'DOC-002', event: { ...award.event, title: 'Spring Cup' } },
});

function card(title: string): HTMLElement {
  return screen.getByRole('article', { name: new RegExp(title) });
}

describe('AdminAiFlagsContainer', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
    useAdminAiFlagsStore.setState({ flags: null, loading: false, error: null, running: null, notice: null });
  });

  it('shows loading, then the flags with reasons as text, score, award data and status', async () => {
    let resolve: (value: { flags: (typeof open)[] }) => void = () => undefined;
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AdminAiFlagsContainer />);
    expect(screen.getByRole('heading', { name: 'AI-флаги' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка');

    resolve({ flags: [open, confirmed] });
    const first = await waitFor(() => card('City Olympiad'));
    const view = within(first);
    expect(view.getByText('Оценка риска: 0.90')).toBeInTheDocument();
    expect(view.getByText('Такой номер документа уже есть у другой организации')).toBeInTheDocument();
    expect(view.getByText('Необычно много наград за одно событие')).toBeInTheDocument();
    expect(view.getByText('Модель считает награду неправдоподобной')).toBeInTheDocument();
    // Model text is shown as plain text, never as HTML.
    expect(view.getByText('<b>number reused</b>')).toBeInTheDocument();
    expect(view.getByText('Модель: mock')).toBeInTheDocument();
    expect(view.getByText('DOC-001')).toBeInTheDocument();
    expect(view.getByText('Demo School')).toBeInTheDocument();
    expect(view.getByText('Диплом · 1 место')).toBeInTheDocument();
    expect(view.getByText('01.03.2027')).toBeInTheDocument();
    expect(view.getByText('Областной')).toBeInTheDocument();
    expect(view.getByText('Действителен')).toBeInTheDocument();
    expect(view.getByText('Открыт')).toBeInTheDocument();

    const second = within(card('Spring Cup'));
    expect(second.getByText('Подтверждён')).toBeInTheDocument();
    expect(second.getByText('Дата события ещё не наступила')).toBeInTheDocument();
    expect(second.getByText('Только проверки по правилам')).toBeInTheDocument();
  });

  it('shows the buttons only for an open flag', async () => {
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockResolvedValue({ flags: [open, confirmed] });
    render(<AdminAiFlagsContainer />);

    const first = within(await waitFor(() => card('City Olympiad')));
    expect(first.getByRole('button', { name: 'Подтвердить' })).toBeEnabled();
    expect(first.getByRole('button', { name: 'Отклонить' })).toBeEnabled();
    expect(within(card('Spring Cup')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('confirms a flag, disables the buttons while it runs and shows the result', async () => {
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockResolvedValue({ flags: [open, makeAiFlag({ id: 'f3' })] });
    let resolve: (value: typeof open) => void = () => undefined;
    vi.mocked(aiFlagsApi.updateAiFlagStatus).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AdminAiFlagsContainer />);

    const list = await screen.findByRole('list', { name: 'Список AI-флагов' });
    const [firstItem] = within(list).getAllByRole('article');
    fireEvent.click(within(firstItem).getByRole('button', { name: 'Подтвердить' }));
    fireEvent.click(within(firstItem).getByRole('button', { name: 'Выполняется…' }));

    expect(aiFlagsApi.updateAiFlagStatus).toHaveBeenCalledTimes(1);
    expect(aiFlagsApi.updateAiFlagStatus).toHaveBeenCalledWith('f1', 'confirmed');
    for (const button of within(list).getAllByRole('button')) {
      expect(button).toBeDisabled();
    }

    resolve({ ...open, status: 'confirmed' });
    expect(await screen.findByText('Флаг по документу № DOC-001 подтверждён')).toBeInTheDocument();
    expect(within(firstItem).getByText('Подтверждён')).toBeInTheDocument();
    expect(within(firstItem).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the conflict text and loads the list again after 409', async () => {
    vi.mocked(aiFlagsApi.getAdminAiFlags)
      .mockResolvedValueOnce({ flags: [open] })
      .mockResolvedValueOnce({ flags: [{ ...open, status: 'dismissed' }] });
    vi.mocked(aiFlagsApi.updateAiFlagStatus).mockRejectedValue(
      new ApiError(409, 'AI_FLAG_STATUS_CONFLICT', 'x'),
    );
    render(<AdminAiFlagsContainer />);

    fireEvent.click(await screen.findByRole('button', { name: 'Отклонить' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Этот флаг уже рассмотрен. Список обновлён');
    expect(await screen.findByText('Отклонён')).toBeInTheDocument();
    expect(aiFlagsApi.getAdminAiFlags).toHaveBeenCalledTimes(2);
  });

  it('shows the empty text', async () => {
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockResolvedValue({ flags: [] });
    render(<AdminAiFlagsContainer />);
    expect(await screen.findByText('Флагов нет')).toBeInTheDocument();
  });

  it('shows the error with Повторить and loads again', async () => {
    vi.mocked(aiFlagsApi.getAdminAiFlags)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
      .mockResolvedValueOnce({ flags: [open] });
    render(<AdminAiFlagsContainer />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('DOC-001')).toBeInTheDocument();
    expect(aiFlagsApi.getAdminAiFlags).toHaveBeenCalledTimes(2);
  });

  it('shows the texts in Kazakh', async () => {
    useLanguageStore.setState({ language: 'kk' });
    vi.mocked(aiFlagsApi.getAdminAiFlags).mockResolvedValue({ flags: [open] });
    render(<AdminAiFlagsContainer />);

    expect(await screen.findByText('Мұндай құжат нөмірі басқа ұйымда бар')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Растау' })).toBeInTheDocument();
  });
});
