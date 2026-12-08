import { AnnouncementsService, todayInAlmaty } from './announcements.service.js';
import type {
  AnnouncementRow,
  OrganizationAwardsRepository,
} from './organization-awards.repository.js';

const row: AnnouncementRow = {
  id: 'event-1',
  title: 'City olympiad',
  eventDate: new Date('2026-12-09'),
  level: 'regional',
  subject: 'mathematics',
  description: null,
  registrationUrl: null,
  registrationDeadline: null,
  organization: { name: 'School 1' },
};

describe('todayInAlmaty', () => {
  // Asia/Almaty is UTC+5, so local midnight of 9 December is 19:00 UTC on 8 December.
  it.each([
    ['one millisecond before local midnight', '2026-12-08T18:59:59.999Z', '2026-12-08'],
    ['at local midnight', '2026-12-08T19:00:00.000Z', '2026-12-09'],
    ['when the UTC day is still the previous one', '2026-12-08T23:30:00.000Z', '2026-12-09'],
    ['at the start of the UTC day', '2026-12-09T00:00:00.000Z', '2026-12-09'],
    ['across a year boundary', '2026-12-31T19:00:00.000Z', '2027-01-01'],
  ])('gives the Almaty date %s', (_, now, expected) => {
    expect(todayInAlmaty(new Date(now))).toBe(expected);
  });
});

describe('AnnouncementsService', () => {
  const repository = { listAnnouncements: vi.fn() };
  let now = new Date('2026-12-08T10:00:00.000Z');
  const service = new AnnouncementsService(
    repository as unknown as OrganizationAwardsRepository,
    () => now,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.listAnnouncements.mockResolvedValue([]);
  });

  it('asks for events after the Almaty date, which changes at local midnight', async () => {
    now = new Date('2026-12-08T18:59:59.999Z');
    await service.list();
    // An event on 9 December is still announced (9 > 8) ...
    expect(repository.listAnnouncements).toHaveBeenLastCalledWith(
      new Date('2026-12-08T00:00:00.000Z'),
    );

    now = new Date('2026-12-08T19:00:00.000Z');
    await service.list();
    // ... and from local midnight it is today, so it is no longer announced (9 > 9 is false).
    expect(repository.listAnnouncements).toHaveBeenLastCalledWith(
      new Date('2026-12-09T00:00:00.000Z'),
    );
  });

  it('returns dates as YYYY-MM-DD, null for empty values and only the public fields', async () => {
    repository.listAnnouncements.mockResolvedValue([
      row,
      {
        ...row,
        id: 'event-2',
        eventDate: new Date('2026-12-20'),
        description: 'Final round',
        registrationUrl: 'https://olymp.kz/register',
        registrationDeadline: new Date('2026-12-15'),
      },
    ]);

    const response = await service.list();

    expect(response).toStrictEqual({
      announcements: [
        {
          id: 'event-1',
          title: 'City olympiad',
          date: '2026-12-09',
          level: 'regional',
          subject: 'mathematics',
          description: null,
          registrationUrl: null,
          registrationDeadline: null,
          organization: { name: 'School 1' },
        },
        {
          id: 'event-2',
          title: 'City olympiad',
          date: '2026-12-20',
          level: 'regional',
          subject: 'mathematics',
          description: 'Final round',
          registrationUrl: 'https://olymp.kz/register',
          registrationDeadline: '2026-12-15',
          organization: { name: 'School 1' },
        },
      ],
    });
  });
});
