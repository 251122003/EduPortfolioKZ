import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as factsApi from '../../api/facts';
import { ApiError } from '../../api/http';
import { useAdminFactsStore } from '../../stores/adminFactsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { makeAdminFact } from '../../test/facts';
import type { AdminFact } from '../../types/api';
import { AdminFactsContainer } from './AdminFactsContainer';

vi.mock('../../api/facts', () => ({
  getCurrentFact: vi.fn(),
  getAdminFacts: vi.fn(),
  createFact: vi.fn(),
  updateFact: vi.fn(),
}));

const active = makeAdminFact({ id: 'f1', textRu: 'Первый факт' });
const inactive = makeAdminFact({
  id: 'f2',
  textRu: 'Второй факт',
  active: false,
  theme: 'books',
});

function card(text: string): HTMLElement {
  return screen.getByRole('article', { name: text });
}

async function openList(facts: AdminFact[] = [active, inactive]): Promise<void> {
  vi.mocked(factsApi.getAdminFacts).mockResolvedValue({ facts });
  render(<AdminFactsContainer />);
  await screen.findByRole('list', { name: 'Список фактов' });
}

function fill(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('AdminFactsContainer', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
    useAdminFactsStore.setState({
      facts: null,
      loading: false,
      error: null,
      saving: null,
      notice: null,
    });
  });

  it('shows loading, then the facts with theme, status and source', async () => {
    let resolve: (value: { facts: AdminFact[] }) => void = () => undefined;
    vi.mocked(factsApi.getAdminFacts).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AdminFactsContainer />);
    expect(screen.getByRole('heading', { name: 'Факты' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка');

    resolve({ facts: [active, inactive] });
    const first = await waitFor(() => card('Первый факт'));
    expect(within(first).getByText('Показывается')).toBeInTheDocument();
    expect(within(first).getByText('История')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'Britannica Kids' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(first).getByRole('button', { name: 'Выключить' })).toBeInTheDocument();
    const second = card('Второй факт');
    expect(within(second).getByText('Выключен')).toBeInTheDocument();
    expect(within(second).getByText('Книги')).toBeInTheDocument();
    expect(within(second).getByRole('button', { name: 'Включить' })).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    vi.mocked(factsApi.getAdminFacts).mockResolvedValue({ facts: [] });
    render(<AdminFactsContainer />);
    expect(await screen.findByText('Фактов пока нет')).toBeInTheDocument();
  });

  it('shows a load error and retries', async () => {
    vi.mocked(factsApi.getAdminFacts).mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'no'));
    render(<AdminFactsContainer />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Недостаточно прав');

    vi.mocked(factsApi.getAdminFacts).mockResolvedValue({ facts: [active] });
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('article', { name: 'Первый факт' })).toBeInTheDocument();
  });

  it('turns a fact off once even on a double click', async () => {
    await openList();
    let resolve: (value: AdminFact) => void = () => undefined;
    vi.mocked(factsApi.updateFact).mockReturnValue(new Promise((r) => (resolve = r)));

    const button = within(card('Первый факт')).getByRole('button', {
      name: 'Выключить',
    });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(factsApi.updateFact).toHaveBeenCalledTimes(1);
    expect(factsApi.updateFact).toHaveBeenCalledWith('f1', { active: false });
    expect(button).toBeDisabled();
    expect(within(card('Второй факт')).getByRole('button', { name: 'Включить' })).toBeDisabled();

    resolve({ ...active, active: false });
    expect(await screen.findByRole('status')).toHaveTextContent('Факт выключен');
    expect(within(card('Первый факт')).getByText('Выключен')).toBeInTheDocument();
  });

  it('checks the form on the client and does not send a non-https link', async () => {
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить факт' }));
    const form = screen.getByRole('form', { name: 'Новый факт' });

    fireEvent.click(within(form).getByRole('button', { name: 'Добавить' }));
    expect(within(form).getAllByText('Заполните поле')).toHaveLength(4);

    fill('Текст на русском', 'Новый факт');
    fill('Текст на казахском', 'Жаңа дерек');
    fill('Название источника', 'UN');
    fill('Ссылка на источник', 'http://un.org');
    fireEvent.click(within(form).getByRole('button', { name: 'Добавить' }));
    expect(within(form).getByText('Ссылка должна начинаться с https://')).toBeInTheDocument();
    expect(factsApi.createFact).not.toHaveBeenCalled();
  });

  it('adds a fact once on a double submit and puts it first', async () => {
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить факт' }));
    fill('Текст на русском', '  Новый факт  ');
    fill('Текст на казахском', 'Жаңа дерек');
    fill('Название источника', 'UN');
    fill('Ссылка на источник', 'https://un.org');
    fireEvent.change(screen.getByLabelText('Тема'), {
      target: { value: 'world' },
    });

    const created = makeAdminFact({
      id: 'f3',
      textRu: 'Новый факт',
      theme: 'world',
    });
    let resolve: (value: AdminFact) => void = () => undefined;
    vi.mocked(factsApi.createFact).mockReturnValue(new Promise((r) => (resolve = r)));
    const submit = screen.getByRole('button', { name: 'Добавить' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(factsApi.createFact).toHaveBeenCalledTimes(1);
    expect(factsApi.createFact).toHaveBeenCalledWith({
      textRu: 'Новый факт',
      textKk: 'Жаңа дерек',
      sourceName: 'UN',
      sourceUrl: 'https://un.org',
      theme: 'world',
      active: true,
    });

    resolve(created);
    expect(await screen.findByRole('status')).toHaveTextContent('Факт добавлен');
    expect(screen.queryByRole('form', { name: 'Новый факт' })).not.toBeInTheDocument();
    const items = within(screen.getByRole('list', { name: 'Список фактов' })).getAllByRole('article');
    expect(items[0]).toHaveAccessibleName('Новый факт');
  });

  it('edits a fact and keeps the form open on a server error', async () => {
    await openList();
    fireEvent.click(within(card('Первый факт')).getByRole('button', { name: 'Изменить' }));
    const form = screen.getByRole('form', { name: 'Изменение факта' });
    expect(within(form).getByLabelText('Текст на русском')).toHaveValue('Первый факт');
    expect(within(form).queryByLabelText('Показывать на главной')).not.toBeInTheDocument();

    vi.mocked(factsApi.updateFact).mockRejectedValueOnce(new ApiError(422, 'VALIDATION_ERROR', 'bad'));
    fill('Название источника', 'UNESCO');
    fireEvent.click(within(form).getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте правильность');
    expect(screen.getByRole('form', { name: 'Изменение факта' })).toBeInTheDocument();

    vi.mocked(factsApi.updateFact).mockResolvedValue({
      ...active,
      sourceName: 'UNESCO',
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Факт сохранён');
    expect(factsApi.updateFact).toHaveBeenLastCalledWith('f1', expect.objectContaining({ sourceName: 'UNESCO' }));
    expect(within(card('Первый факт')).getByRole('link', { name: 'UNESCO' })).toBeInTheDocument();
  });

  it('reloads the list when the fact is gone', async () => {
    await openList();
    vi.mocked(factsApi.updateFact).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'gone'));
    vi.mocked(factsApi.getAdminFacts).mockResolvedValue({ facts: [inactive] });
    fireEvent.click(within(card('Первый факт')).getByRole('button', { name: 'Выключить' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Факт не найден. Список обновлён');
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Первый факт' })).not.toBeInTheDocument());
  });

  it('cancels the add form', async () => {
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить факт' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByRole('form', { name: 'Новый факт' })).not.toBeInTheDocument();
  });
});
