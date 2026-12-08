import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../auth/clock.js';
import { dateOnly } from './date-only.js';
import {
  type AnnouncementRow,
  OrganizationAwardsRepository,
} from './organization-awards.repository.js';
import type { AnnouncementsResponse, EventAnnouncement } from './organization-awards.types.js';

/** Kazakhstan calendar: "today" and "future" for announcements are counted in this zone. */
const ANNOUNCEMENTS_TIME_ZONE = 'Asia/Almaty';

const almatyDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: ANNOUNCEMENTS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date in Asia/Almaty at the given moment, as YYYY-MM-DD. */
export function todayInAlmaty(now: Date): string {
  const parts = almatyDateFormat.formatToParts(now);
  const part = (type: 'year' | 'month' | 'day'): string => {
    const value = parts.find((item) => item.type === type)?.value;
    if (value === undefined) {
      throw new Error(`Intl.DateTimeFormat gave no ${type}`);
    }
    return value;
  };
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// BE-32: the public list of upcoming competitions for the home page.
// An event is announced when it is flagged, its date is strictly after today in Asia/Almaty
// (an event of today is no longer announced) and its organization is verified now.
// The registration deadline does not affect the choice.
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly repository: OrganizationAwardsRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** GET /announcements. */
  async list(): Promise<AnnouncementsResponse> {
    // The calendar day as midnight UTC, the same form as eventDate of POST /events: the
    // repository compares it with the DATE column, so no database time zone is involved.
    const today = new Date(`${todayInAlmaty(this.clock())}T00:00:00.000Z`);
    const rows = await this.repository.listAnnouncements(today);
    return { announcements: rows.map(toEventAnnouncement) };
  }
}

function toEventAnnouncement(row: AnnouncementRow): EventAnnouncement {
  return {
    id: row.id,
    title: row.title,
    date: dateOnly(row.eventDate),
    level: row.level,
    subject: row.subject,
    description: row.description,
    registrationUrl: row.registrationUrl,
    registrationDeadline: row.registrationDeadline === null ? null : dateOnly(row.registrationDeadline),
    organization: { name: row.organization.name },
  };
}
