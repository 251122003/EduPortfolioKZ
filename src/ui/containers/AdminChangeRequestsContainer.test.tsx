import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as changeRequestsApi from '../../api/changeRequests';
import { ApiError } from '../../api/http';
import { useAdminChangeRequestsStore } from '../../stores/adminChangeRequestsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { makeAdminChangeRequest } from '../../test/changeRequests';
import type { AdminChangeRequest, AdminChangeRequestsResponse } from '../../types/api';
import { AdminChangeRequestsContainer } from './AdminChangeRequestsContainer';

vi.mock('../../api/changeRequests', () => ({
  getAdminChangeRequests: vi.fn(),
  reviewChangeRequest: vi.fn(),
}));

const award = makeAdminChangeRequest().award;
const pending = makeAdminChangeRequest({ id: 'cr1', type: 'change_iin', reason: 'Ошибка в ИИН участника' });
const second = makeAdminChangeRequest({ id: 'cr2', award: { ...award, documentNumber: 'DOC-002' } });
const rejected = makeAdminChangeRequest({
  id: 'cr3',
  status: 'rejected',
  reviewComment: 'Нет оснований',
  award: { ...award, documentNumber: 'DOC-003' },
});

function card(documentNumber: string): HTMLElement {
  return screen.getByRole('article', { name: new RegExp(documentNumber) });
}

describe('AdminChangeRequestsContainer (FE-23)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
    useAdminChangeRequestsStore.setState({ requests: null, loading: false, error: null, running: null, notice: null });
  });

  it('shows loading, then the requests in server order with type, reason, organization and award', async () => {
    let resolve: (value: AdminChangeRequestsResponse) => void = () => undefined;
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AdminChangeRequestsContainer />);
    expect(screen.getByRole('heading', { name: 'Заявки на изменение' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка');

    resolve({ changeRequests: [pending, rejected] });
    const list = await screen.findByRole('list', { name: 'Список заявок на изменение' });
    const [first, last] = within(list).getAllByRole('article');
    const view = within(first);
    expect(view.getByRole('heading', { name: 'Смена ИИН участника' })).toBeInTheDocument();
    expect(view.getByText('На рассмотрении')).toBeInTheDocument();
    expect(view.getByText('Ошибка в ИИН участника')).toBeInTheDocument();
    expect(view.getByText('Demo School')).toBeInTheDocument();
    expect(view.getByText('DOC-001')).toBeInTheDocument();
    expect(view.getByText('City Olympiad · Диплом · 1 место')).toBeInTheDocument();
    expect(view.getByText('15.03.2025')).toBeInTheDocument();
    expect(view.getByText('Областной')).toBeInTheDocument();
    expect(view.getByText('Действителен')).toBeInTheDocument();

    expect(within(last).getByText('Отклонена')).toBeInTheDocument();
    expect(within(last).getByText('Нет оснований')).toBeInTheDocument();
  });

  it('shows the buttons only for a pending request', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({ changeRequests: [pending, rejected] });
    render(<AdminChangeRequestsContainer />);

    const first = within(await waitFor(() => card('DOC-001')));
    expect(first.getByRole('button', { name: 'Одобрить' })).toBeEnabled();
    expect(first.getByRole('button', { name: 'Отклонить' })).toBeEnabled();
    expect(within(card('DOC-003')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('approves, disables every button while it runs and shows the result', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({ changeRequests: [pending, second] });
    let resolve: (value: AdminChangeRequest) => void = () => undefined;
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<AdminChangeRequestsContainer />);

    const list = await screen.findByRole('list', { name: 'Список заявок на изменение' });
    fireEvent.click(within(card('DOC-001')).getByRole('button', { name: 'Одобрить' }));
    fireEvent.click(within(card('DOC-001')).getByRole('button', { name: 'Выполняется…' }));

    expect(changeRequestsApi.reviewChangeRequest).toHaveBeenCalledTimes(1);
    expect(changeRequestsApi.reviewChangeRequest).toHaveBeenCalledWith('cr1', 'approve', undefined);
    for (const button of within(list).getAllByRole('button')) {
      expect(button).toBeDisabled();
    }

    resolve({ ...pending, status: 'approved', award: { ...award, status: 'corrected' } });
    expect(await screen.findByText('Заявка по документу № DOC-001 одобрена')).toBeInTheDocument();
    expect(within(card('DOC-001')).getByText('Одобрена')).toBeInTheDocument();
    expect(within(card('DOC-001')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('requires a comment to reject and sends it trimmed', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({ changeRequests: [pending] });
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockResolvedValue({
      ...pending,
      status: 'rejected',
      reviewComment: 'Нет документов',
    });
    render(<AdminChangeRequestsContainer />);

    fireEvent.click(await screen.findByRole('button', { name: 'Отклонить' }));
    const comment = screen.getByLabelText('Причина отклонения');
    fireEvent.click(screen.getByRole('button', { name: 'Отклонить заявку' }));
    expect(comment).toHaveAccessibleDescription(/Заполните это поле/);
    expect(comment).toHaveFocus();
    expect(changeRequestsApi.reviewChangeRequest).not.toHaveBeenCalled();

    fireEvent.change(comment, { target: { value: '  Нет документов ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отклонить заявку' }));

    expect(await screen.findByText('Заявка по документу № DOC-001 отклонена')).toBeInTheDocument();
    expect(changeRequestsApi.reviewChangeRequest).toHaveBeenCalledWith('cr1', 'reject', 'Нет документов');
    expect(screen.queryByLabelText('Причина отклонения')).not.toBeInTheDocument();
    expect(within(card('DOC-001')).getByText('Нет документов')).toBeInTheDocument();
  });

  it('cancels a rejection without a request', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({ changeRequests: [pending] });
    render(<AdminChangeRequestsContainer />);

    fireEvent.click(await screen.findByRole('button', { name: 'Отклонить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));

    expect(screen.queryByLabelText('Причина отклонения')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Одобрить' })).toBeEnabled();
    expect(changeRequestsApi.reviewChangeRequest).not.toHaveBeenCalled();
  });

  it('shows the conflict text and loads the list again after 409', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests)
      .mockResolvedValueOnce({ changeRequests: [pending] })
      .mockResolvedValueOnce({ changeRequests: [{ ...pending, status: 'approved' }] });
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockRejectedValue(
      new ApiError(409, 'CHANGE_REQUEST_STATUS_CONFLICT', 'server text'),
    );
    render(<AdminChangeRequestsContainer />);

    fireEvent.click(await screen.findByRole('button', { name: 'Одобрить' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Эта заявка уже рассмотрена. Список обновлён');
    expect(await screen.findByText('Одобрена')).toBeInTheDocument();
    expect(changeRequestsApi.getAdminChangeRequests).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });

  it('keeps the request pending after 409 PARTICIPANT_DATA_MISMATCH on approve', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({ changeRequests: [pending] });
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockRejectedValue(
      new ApiError(409, 'PARTICIPANT_DATA_MISMATCH', 'server text'),
    );
    render(<AdminChangeRequestsContainer />);

    fireEvent.click(await screen.findByRole('button', { name: 'Одобрить' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ФИО или телефон не совпадают');
    expect(within(card('DOC-001')).getByRole('button', { name: 'Отклонить' })).toBeEnabled();
    expect(changeRequestsApi.getAdminChangeRequests).toHaveBeenCalledTimes(1);
  });

  it('shows the not-found text after 404', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests)
      .mockResolvedValueOnce({ changeRequests: [pending] })
      .mockResolvedValueOnce({ changeRequests: [] });
    vi.mocked(changeRequestsApi.reviewChangeRequest).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
    render(<AdminChangeRequestsContainer />);

    fireEvent.click(await screen.findByRole('button', { name: 'Одобрить' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Заявка не найдена. Список обновлён');
    expect(await screen.findByText('Заявок нет')).toBeInTheDocument();
  });

  it('shows the error with Повторить and loads again', async () => {
    vi.mocked(changeRequestsApi.getAdminChangeRequests)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
      .mockResolvedValueOnce({ changeRequests: [pending] });
    render(<AdminChangeRequestsContainer />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('DOC-001')).toBeInTheDocument();
    expect(changeRequestsApi.getAdminChangeRequests).toHaveBeenCalledTimes(2);
  });

  it('shows the texts in Kazakh', async () => {
    useLanguageStore.setState({ language: 'kk' });
    vi.mocked(changeRequestsApi.getAdminChangeRequests).mockResolvedValue({ changeRequests: [pending] });
    render(<AdminChangeRequestsContainer />);

    expect(await screen.findByRole('button', { name: 'Мақұлдау' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Өзгертуге өтінімдер' })).toBeInTheDocument();
  });
});
