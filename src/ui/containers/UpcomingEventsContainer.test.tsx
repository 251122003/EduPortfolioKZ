import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as announcementsApi from '../../api/announcements';
import { ApiError } from '../../api/http';
import { useLanguageStore } from '../../stores/languageStore';
import { makeAnnouncement } from '../../test/announcements';
import type { AnnouncementsResponse } from '../../types/api';
import { UpcomingEventsContainer } from './UpcomingEventsContainer';

// No network in tests: the API client is replaced with a stub.
vi.mock('../../api/announcements', () => ({ getAnnouncements: vi.fn() }));

const full = makeAnnouncement({
  id: 'a1',
  title: 'Республиканская олимпиада',
  date: '2026-03-12',
  level: 'national',
  subject: 'physics',
  description: 'Финал для 9–11 классов',
  registrationUrl: 'https://olymp.kz/register?round=final',
  registrationDeadline: '2026-03-01',
  organization: { name: 'Центр «Дарын»' },
});

function respond(announcements = [full]): void {
  vi.mocked(announcementsApi.getAnnouncements).mockResolvedValue({ announcements });
}

async function cards(): Promise<HTMLElement[]> {
  const list = await screen.findByRole('list', { name: 'Список предстоящих соревнований' });
  return within(list).getAllByRole('listitem');
}

describe('UpcomingEventsContainer', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLanguageStore.setState({ language: 'ru' });
  });

  afterEach(() => {
    useLanguageStore.setState({ language: 'ru' });
  });

  it('shows the title and loading until the answer comes', async () => {
    let resolve: (value: AnnouncementsResponse) => void = () => undefined;
    vi.mocked(announcementsApi.getAnnouncements).mockReturnValue(new Promise((done) => (resolve = done)));
    render(<UpcomingEventsContainer />);

    expect(screen.getByRole('heading', { level: 2, name: 'Предстоящие соревнования' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');

    resolve({ announcements: [full] });
    expect(await cards()).toHaveLength(1);
    expect(screen.queryByText('Загрузка…')).not.toBeInTheDocument();
  });

  it('shows a filled card with the registration link in a new tab', async () => {
    respond();
    render(<UpcomingEventsContainer />);

    const [card] = await cards();
    expect(within(card).getByRole('heading', { level: 3, name: 'Республиканская олимпиада' })).toBeInTheDocument();
    expect(card).toHaveTextContent('12.03.2026 · Республиканский · Физика');
    expect(card).toHaveTextContent('Организатор: Центр «Дарын»');
    expect(card).toHaveTextContent('Финал для 9–11 классов');
    // The deadline has passed by this date, and the competition is still listed.
    expect(card).toHaveTextContent('Регистрация до 01.03.2026');

    const link = within(card).getByRole('link', { name: 'Перейти к регистрации (откроется в новой вкладке)' });
    expect(link).toHaveAttribute('href', 'https://olymp.kz/register?round=final');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows a card without the optional fields: no link, description or deadline', async () => {
    respond([makeAnnouncement({ id: 'a2', title: 'Городская олимпиада' })]);
    render(<UpcomingEventsContainer />);

    const [card] = await cards();
    expect(within(card).getByRole('heading', { level: 3, name: 'Городская олимпиада' })).toBeInTheDocument();
    expect(card).toHaveTextContent('12.03.2026 · Областной · Математика');
    expect(card).toHaveTextContent('Организатор: Школа № 1');
    expect(card).not.toHaveTextContent('Регистрация до');
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
    // Only the date line and the organizer: no empty description line.
    expect(card.querySelectorAll('p')).toHaveLength(2);
  });

  it.each([
    ['an HTTP link', 'http://olymp.kz/register'],
    ['a javascript link', 'javascript:alert(1)'],
  ])('does not show %s, but shows the rest of the card', async (_, registrationUrl) => {
    respond([makeAnnouncement({ registrationUrl, description: 'Городской тур' })]);
    render(<UpcomingEventsContainer />);

    const [card] = await cards();
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
    expect(card).toHaveTextContent('Городская олимпиада');
    expect(card).toHaveTextContent('Городской тур');
  });

  it('keeps the order of the server answer', async () => {
    respond([
      makeAnnouncement({ id: 'x', title: 'Третья', date: '2026-05-01' }),
      makeAnnouncement({ id: 'y', title: 'Первая', date: '2026-03-01' }),
      makeAnnouncement({ id: 'z', title: 'Вторая', date: '2026-04-01' }),
    ]);
    render(<UpcomingEventsContainer />);

    const titles = (await cards()).map((card) => within(card).getByRole('heading', { level: 3 }).textContent);
    expect(titles).toEqual(['Третья', 'Первая', 'Вторая']);
  });

  it('shows the empty text when there are no announcements', async () => {
    respond([]);
    render(<UpcomingEventsContainer />);

    expect(await screen.findByText('Пока нет анонсов предстоящих соревнований')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows a quiet error with a retry that loads again', async () => {
    vi.mocked(announcementsApi.getAnnouncements)
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Network error'))
      .mockResolvedValueOnce({ announcements: [full] });
    render(<UpcomingEventsContainer />);

    expect(await screen.findByText('Не удалось загрузить анонсы соревнований')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await cards()).toHaveLength(1);
    expect(announcementsApi.getAnnouncements).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Не удалось загрузить анонсы соревнований')).not.toBeInTheDocument();
  });

  it('works in Kazakh', async () => {
    useLanguageStore.setState({ language: 'kk' });
    respond();
    render(<UpcomingEventsContainer />);

    expect(screen.getByRole('heading', { level: 2, name: 'Алдағы жарыстар' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Алдағы жарыстар тізімі' });
    const [card] = within(list).getAllByRole('listitem');
    expect(card).toHaveTextContent('Ұйымдастырушы: Центр «Дарын»');
    expect(card).toHaveTextContent('Тіркелудің соңғы күні: 01.03.2026');
    expect(within(card).getByRole('link', { name: 'Тіркелуге өту (жаңа қойындыда ашылады)' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
  });

  it('shows the Kazakh error text', async () => {
    useLanguageStore.setState({ language: 'kk' });
    vi.mocked(announcementsApi.getAnnouncements).mockRejectedValue(new ApiError(500, 'INTERNAL', 'x'));
    render(<UpcomingEventsContainer />);

    expect(await screen.findByText('Жарыстар туралы хабарландыруларды жүктеу мүмкін болмады')).toBeInTheDocument();
  });
});
