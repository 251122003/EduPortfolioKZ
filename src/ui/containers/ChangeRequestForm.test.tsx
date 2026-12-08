import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as changeRequestsApi from '../../api/changeRequests';
import { ApiError } from '../../api/http';
import * as organizationApi from '../../api/organization';
import { useChangeRequestsStore } from '../../stores/changeRequestsStore';
import { useLanguageStore } from '../../stores/languageStore';
import { useOrganizationStore } from '../../stores/organizationStore';
import { makeOrgChangeRequest } from '../../test/changeRequests';
import { makeOrgAward } from '../../test/organization';
import { OrgAwardsContainer } from './OrgAwardsContainer';

vi.mock('../../api/organization', () => ({
  getOrganizationAwards: vi.fn(),
  getEvents: vi.fn(),
  createEvent: vi.fn(),
  createAward: vi.fn(),
  updateAward: vi.fn(),
}));

vi.mock('../../api/changeRequests', () => ({
  createChangeRequest: vi.fn(),
  getChangeRequests: vi.fn(),
}));

const IIN = '080101500125';
const PHONE = '+7 701 234 56 78';

const active = makeOrgAward({ id: 'oa1', documentNumber: 'DOC-1', event: { id: 'e1', title: 'Олимпиада', date: '2025-03-15' } });
const second = makeOrgAward({ id: 'oa2', documentNumber: 'DOC-2', event: { id: 'e1', title: 'Олимпиада', date: '2025-03-15' } });
const revoked = makeOrgAward({ id: 'oa3', documentNumber: 'DOC-3', status: 'revoked' });

function card(documentNumber: string): HTMLElement {
  const cell = screen.getByText(documentNumber);
  const article = cell.closest('article');
  if (article === null) throw new Error('no card');
  return article;
}

async function openForm(documentNumber = 'DOC-1'): Promise<HTMLElement> {
  await screen.findByText(documentNumber);
  fireEvent.click(within(card(documentNumber)).getByRole('button', { name: 'Запросить изменение' }));
  return screen.getByRole('form', { name: 'Заявка на изменение' });
}

function change(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillChangeIin(iin = IIN): void {
  change('Что изменить', 'change_iin');
  change('Причина', '  Ошибка в ИИН  ');
  change('Новый ИИН участника', iin);
  change('ФИО участника', ' Петров Пётр ');
  change('Телефон участника', PHONE);
}

function submit(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Отправить заявку' }));
}

describe('ChangeRequestForm (FE-22)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
    useOrganizationStore.setState({ awards: null, loading: false, error: null });
    useChangeRequestsStore.setState({ requests: [], loading: false, error: null });
    vi.mocked(organizationApi.getOrganizationAwards).mockResolvedValue({ awards: [active, second, revoked] });
  });

  it('has a button only on awards that are not revoked, next to "Исправить"', async () => {
    render(<OrgAwardsContainer />);
    await screen.findByText('DOC-1');

    expect(within(card('DOC-1')).getByRole('button', { name: 'Исправить' })).toBeEnabled();
    expect(within(card('DOC-1')).getByRole('button', { name: 'Запросить изменение' })).toBeEnabled();
    expect(within(card('DOC-3')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('opens the form in the card and disables the buttons of every card', async () => {
    render(<OrgAwardsContainer />);
    await openForm();

    expect(within(card('DOC-2')).getByRole('button', { name: 'Исправить' })).toBeDisabled();
    expect(within(card('DOC-2')).getByRole('button', { name: 'Запросить изменение' })).toBeDisabled();
    // Revoke is the default: no participant fields.
    expect(screen.getByLabelText('Что изменить')).toHaveValue('revoke');
    expect(screen.queryByLabelText('Новый ИИН участника')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(within(card('DOC-2')).getByRole('button', { name: 'Запросить изменение' })).toBeEnabled();
  });

  it('requires a reason and sends nothing without it', async () => {
    render(<OrgAwardsContainer />);
    await openForm();
    change('Причина', '   ');
    submit();

    expect(screen.getByLabelText('Причина')).toHaveAccessibleDescription(
      'Обязательно. Администратор увидит этот текст Заполните это поле',
    );
    expect(screen.getByLabelText('Причина')).toHaveFocus();
    expect(changeRequestsApi.createChangeRequest).not.toHaveBeenCalled();
  });

  it('sends a revoke with the trimmed reason and no participant, then shows the result', async () => {
    const created = makeOrgChangeRequest({ id: 'cr9', award: { ...makeOrgChangeRequest().award, id: 'oa1' } });
    vi.mocked(changeRequestsApi.createChangeRequest).mockResolvedValue(created);
    render(<OrgAwardsContainer />);
    await openForm();
    change('Причина', '  Выдана по ошибке ');
    submit();

    await waitFor(() =>
      expect(changeRequestsApi.createChangeRequest).toHaveBeenCalledWith({
        awardId: 'oa1',
        type: 'revoke',
        reason: 'Выдана по ошибке',
      }),
    );
    expect(await within(card('DOC-1')).findByRole('status')).toHaveTextContent(
      'Заявка отправлена и ждёт решения администратора',
    );
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(useChangeRequestsStore.getState().requests).toEqual([created]);
  });

  it.each([
    ['08010150012', 'ИИН должен состоять из 12 цифр'],
    ['080101500126', 'Проверьте ИИН: такого номера не существует'],
  ])('checks the new IIN %s like /register', async (iin, text) => {
    render(<OrgAwardsContainer />);
    await openForm();
    fillChangeIin(iin);
    submit();

    expect(screen.getByLabelText('Новый ИИН участника')).toHaveAccessibleDescription(new RegExp(text));
    expect(screen.getByLabelText('Новый ИИН участника')).toHaveFocus();
    expect(changeRequestsApi.createChangeRequest).not.toHaveBeenCalled();
  });

  it('requires the name and a full phone', async () => {
    render(<OrgAwardsContainer />);
    await openForm();
    fillChangeIin();
    change('ФИО участника', ' ');
    change('Телефон участника', '123');
    submit();

    expect(screen.getByLabelText('ФИО участника')).toHaveAccessibleDescription(/Заполните это поле/);
    expect(screen.getByLabelText('Телефон участника')).toHaveAccessibleDescription(/Проверьте номер телефона/);
    expect(changeRequestsApi.createChangeRequest).not.toHaveBeenCalled();
  });

  it('sends a change of IIN with the normalized IIN, then shows neither the IIN nor the phone', async () => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockResolvedValue(makeOrgChangeRequest({ type: 'change_iin' }));
    render(<OrgAwardsContainer />);
    await openForm();
    fillChangeIin('080101 500-125');
    submit();

    await waitFor(() =>
      expect(changeRequestsApi.createChangeRequest).toHaveBeenCalledWith({
        awardId: 'oa1',
        type: 'change_iin',
        reason: 'Ошибка в ИИН',
        payload: { iin: IIN, fullName: 'Петров Пётр', phone: '+77012345678' },
      }),
    );
    await screen.findByText('Заявка отправлена и ждёт решения администратора');
    expect(document.body.innerHTML).not.toContain('500125');
    expect(document.body.innerHTML).not.toContain('234 56 78');
    expect(JSON.stringify(useChangeRequestsStore.getState())).not.toContain('500125');
  });

  it.each(['87011234567', '+77011234567', '7011234567'])(
    'shows the phone %s as +7 701 123 45 67 and sends +77011234567',
    async (phone) => {
      vi.mocked(changeRequestsApi.createChangeRequest).mockResolvedValue(makeOrgChangeRequest({ type: 'change_iin' }));
      render(<OrgAwardsContainer />);
      await openForm();
      fillChangeIin();
      change('Телефон участника', phone);
      expect(screen.getByLabelText('Телефон участника')).toHaveValue('+7 701 123 45 67');
      submit();

      await waitFor(() =>
        expect(changeRequestsApi.createChangeRequest).toHaveBeenCalledWith(
          expect.objectContaining({ payload: { iin: IIN, fullName: 'Петров Пётр', phone: '+77011234567' } }),
        ),
      );
    },
  );

  it('clears the participant fields when the type goes back to revoke', async () => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockResolvedValue(makeOrgChangeRequest());
    render(<OrgAwardsContainer />);
    await openForm();
    fillChangeIin();
    change('Что изменить', 'revoke');
    change('Что изменить', 'change_iin');

    expect(screen.getByLabelText('Новый ИИН участника')).toHaveValue('');
    expect(screen.getByLabelText('Телефон участника')).toHaveValue('');
  });

  it('sends one request on a double click and shows the busy text', async () => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockReturnValue(new Promise(() => undefined));
    render(<OrgAwardsContainer />);
    const form = await openForm();
    change('Причина', 'Ошибка');
    // Two submits before React re-renders the disabled button.
    fireEvent.submit(form);
    fireEvent.submit(form);

    const busy = await screen.findByRole('button', { name: 'Отправляется…' });
    expect(busy).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeDisabled();
    expect(changeRequestsApi.createChangeRequest).toHaveBeenCalledTimes(1);
  });

  it('shows 409 SAME_IIN under the IIN', async () => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockRejectedValue(new ApiError(409, 'SAME_IIN', 'server text'));
    render(<OrgAwardsContainer />);
    await openForm();
    fillChangeIin();
    submit();

    await waitFor(() =>
      expect(screen.getByLabelText('Новый ИИН участника')).toHaveAccessibleDescription(
        /У награды уже этот ИИН. Укажите другой/,
      ),
    );
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });

  it.each([
    [409, 'CHANGE_REQUEST_PENDING', 'По этой награде уже есть заявка на рассмотрении'],
    [409, 'PARTICIPANT_DATA_MISMATCH', 'Участник с таким ИИН уже есть, но ФИО или телефон не совпадают'],
    [403, 'FORBIDDEN', 'Эта страница доступна только организациям'],
    [403, 'ORGANIZATION_NOT_VERIFIED', 'Организация ещё не подтверждена администратором'],
    [422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей'],
    [429, 'TOO_MANY_REQUESTS', 'Слишком много запросов'],
  ])('shows %i %s above the buttons and keeps the values', async (status, code, text) => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockRejectedValue(
      new ApiError(status, code, code === 'VALIDATION_ERROR' ? 'payload.iin: Invalid IIN' : 'server text'),
    );
    render(<OrgAwardsContainer />);
    await openForm();
    fillChangeIin();
    submit();

    const form = screen.getByRole('form', { name: 'Заявка на изменение' });
    expect(await within(form).findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Причина')).toHaveValue('  Ошибка в ИИН  ');
    expect(screen.getByLabelText('Новый ИИН участника')).toHaveValue(IIN);
  });

  it('shows a 422 about the reason under the reason', async () => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'reason: Too long'),
    );
    render(<OrgAwardsContainer />);
    await openForm();
    change('Причина', 'Ошибка');
    submit();

    await waitFor(() =>
      expect(screen.getByLabelText('Причина')).toHaveAccessibleDescription(/Проверьте значение поля/),
    );
  });

  it.each([
    ['AWARD_REVOKED', 409, 'Награда уже отозвана, заявку подать нельзя. Список обновлён'],
    ['NOT_FOUND', 404, 'Награда не найдена. Список обновлён'],
  ])('%s closes the form, shows the text above the list and reloads it', async (code, status, text) => {
    vi.mocked(changeRequestsApi.createChangeRequest).mockRejectedValue(new ApiError(status, code, 'server text'));
    render(<OrgAwardsContainer />);
    await openForm();
    change('Причина', 'Ошибка');
    submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() => expect(organizationApi.getOrganizationAwards).toHaveBeenCalledTimes(2));
  });

  it('shows the form in Kazakh', async () => {
    useLanguageStore.setState({ language: 'kk' });
    render(<OrgAwardsContainer />);
    await screen.findByText('DOC-1');
    fireEvent.click(within(card('DOC-1')).getByRole('button', { name: 'Өзгерту сұрау' }));

    expect(screen.getByRole('form', { name: 'Өзгертуге өтінім' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Өтінім жіберу' })).toBeInTheDocument();
  });
});
