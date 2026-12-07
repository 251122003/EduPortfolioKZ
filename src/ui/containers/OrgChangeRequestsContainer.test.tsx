import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as changeRequestsApi from '../../api/changeRequests';
import { ApiError } from '../../api/http';
import { useChangeRequestsStore } from '../../stores/changeRequestsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { makeOrgChangeRequest } from '../../test/changeRequests';
import type { OrganizationChangeRequestsResponse } from '../../types/api';
import { OrgChangeRequestsContainer } from './OrgChangeRequestsContainer';

vi.mock('../../api/changeRequests', () => ({
  createChangeRequest: vi.fn(),
  getChangeRequests: vi.fn(),
}));

const pending = makeOrgChangeRequest({ id: 'cr1', type: 'change_iin', reason: 'Ошибка в ИИН' });
const rejected = makeOrgChangeRequest({
  id: 'cr2',
  status: 'rejected',
  reviewComment: 'Нет подтверждающих документов',
  reviewedAt: '2026-12-07T10:00:00.000Z',
  award: { ...makeOrgChangeRequest().award, documentNumber: 'DOC-2' },
});
const approved = makeOrgChangeRequest({
  id: 'cr3',
  status: 'approved',
  reviewedAt: '2026-12-07T11:00:00.000Z',
  award: { ...makeOrgChangeRequest().award, documentNumber: 'DOC-3', status: 'revoked' },
});

describe('OrgChangeRequestsContainer (FE-22)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
    useChangeRequestsStore.setState({ requests: null, loading: false, error: null });
  });

  it('shows loading, then each request with type, award, status, reason and comment', async () => {
    let resolve: (value: OrganizationChangeRequestsResponse) => void = () => undefined;
    vi.mocked(changeRequestsApi.getChangeRequests).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<OrgChangeRequestsContainer />);
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка');

    resolve({ changeRequests: [pending, rejected, approved] });
    const list = await screen.findByRole('list', { name: 'Список заявок на изменение' });
    const [first, second, third] = within(list).getAllByRole('article');

    const one = within(first);
    expect(one.getByRole('heading', { name: 'Сменить ИИН участника' })).toBeInTheDocument();
    expect(one.getByText('На рассмотрении')).toBeInTheDocument();
    expect(one.getByText('Ошибка в ИИН')).toBeInTheDocument();
    expect(one.getByText('Городская олимпиада')).toBeInTheDocument();
    expect(one.getByText('15.03.2025')).toBeInTheDocument();
    expect(one.getByText('DOC-2025-001')).toBeInTheDocument();
    expect(one.getByText('Подана 06.12.2026')).toBeInTheDocument();
    expect(one.queryByText(/Комментарий администратора/)).not.toBeInTheDocument();

    const two = within(second);
    expect(two.getByRole('heading', { name: 'Отозвать награду' })).toBeInTheDocument();
    expect(two.getByText('Отклонена')).toBeInTheDocument();
    expect(two.getByText('Нет подтверждающих документов')).toBeInTheDocument();
    expect(two.getByText('Рассмотрена 07.12.2026')).toBeInTheDocument();

    expect(within(third).getByText('Одобрена')).toBeInTheDocument();
  });

  it('shows the empty text', async () => {
    vi.mocked(changeRequestsApi.getChangeRequests).mockResolvedValue({ changeRequests: [] });
    render(<OrgChangeRequestsContainer />);
    expect(await screen.findByText('Заявок пока нет')).toBeInTheDocument();
  });

  it('shows the error with Повторить and loads again', async () => {
    vi.mocked(changeRequestsApi.getChangeRequests)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
      .mockResolvedValueOnce({ changeRequests: [pending] });
    render(<OrgChangeRequestsContainer />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Ошибка в ИИН')).toBeInTheDocument();
    expect(changeRequestsApi.getChangeRequests).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['ORGANIZATION_NOT_VERIFIED', 'Организация ещё не подтверждена администратором'],
    ['FORBIDDEN', 'Эта страница доступна только организациям'],
  ])('shows %s without a retry', async (code, text) => {
    vi.mocked(changeRequestsApi.getChangeRequests).mockRejectedValue(new ApiError(403, code, 'x'));
    render(<OrgChangeRequestsContainer />);

    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the texts in Kazakh', async () => {
    useLanguageStore.setState({ language: 'kk' });
    vi.mocked(changeRequestsApi.getChangeRequests).mockResolvedValue({ changeRequests: [rejected] });
    render(<OrgChangeRequestsContainer />);

    expect(await screen.findByText('Қабылданбады')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Марапатты кері қайтару' })).toBeInTheDocument();
  });
});
