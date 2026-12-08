import { Injectable } from '@nestjs/common';
import {
  type AwardStatus,
  type AwardType,
  type EventLevel,
  type OrgStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

/** The fields an event keeps when an award edit copies it with a new title (UC-4 A1). */
export interface EventCoreRow {
  id: string;
  title: string;
  eventDate: Date;
  level: EventLevel;
  subject: string;
}

/** A whole event as POST /events and GET /events return it, with the announcement fields (BE-32). */
export interface EventRow extends EventCoreRow {
  description: string | null;
  registrationUrl: string | null;
  registrationDeadline: Date | null;
  showInAnnouncements: boolean;
}

/** An announced event as the public GET /announcements reads it (BE-32). */
export interface AnnouncementRow {
  id: string;
  title: string;
  eventDate: Date;
  level: EventLevel;
  subject: string;
  description: string | null;
  registrationUrl: string | null;
  registrationDeadline: Date | null;
  organization: { name: string };
}

/** Every field is required, so each caller says explicitly what the announcement fields are. */
export interface NewEvent {
  organizationId: string;
  title: string;
  eventDate: Date;
  level: EventLevel;
  subject: string;
  description: string | null;
  registrationUrl: string | null;
  registrationDeadline: Date | null;
  showInAnnouncements: boolean;
}

/** An award row with only the fields the organization may see: no IIN, phone or hashes. */
export interface OrganizationAwardRow {
  id: string;
  type: AwardType;
  place: number | null;
  documentNumber: string;
  status: AwardStatus;
  createdAt: Date;
  student: { fullName: string };
  event: { id: string; title: string; eventDate: Date };
}

export interface NewAward {
  organizationId: string;
  eventId: string;
  studentId: string;
  type: AwardType;
  place: number | null;
  documentNumber: string;
  createdBy: string;
}

/** An award as PATCH /awards/:id reads it under a row lock: no student data at all. */
export interface AwardForUpdateRow {
  id: string;
  organizationId: string;
  eventId: string;
  place: number | null;
  documentNumber: string;
  status: AwardStatus;
  // Without the announcement fields: a copy of the event must not take them over.
  event: EventCoreRow;
}

/** Fields PATCH /awards/:id may change; an absent key is left as it is. */
export interface AwardChanges {
  place?: number | null;
  documentNumber?: string;
  eventId?: string;
}

/** updated, or why not: the status is no longer editable, or the document number is taken. */
export type AwardUpdateResult = 'updated' | 'conflict' | 'duplicate';

const eventCoreSelect = {
  id: true,
  title: true,
  eventDate: true,
  level: true,
  subject: true,
} as const;

const eventSelect = {
  ...eventCoreSelect,
  description: true,
  registrationUrl: true,
  registrationDeadline: true,
  showInAnnouncements: true,
} as const;

const awardSelect = {
  id: true,
  type: true,
  place: true,
  documentNumber: true,
  status: true,
  createdAt: true,
  student: { select: { fullName: true } },
  event: { select: { id: true, title: true, eventDate: true } },
} as const;

// events, awards and ai_jobs as the organization works with them (UC-2).
// Every read selects fields explicitly, so IIN, phone and encrypted columns never leave the database.
@Injectable()
export class OrganizationAwardsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The organization of a staff user, or null when the user has none. */
  async findOrganizationOfUser(userId: string): Promise<{ id: string; status: OrgStatus } | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organization: { select: { id: true, status: true } } },
    });
    return user?.organization ?? null;
  }

  createEvent(data: NewEvent, db: DbClient = this.prisma): Promise<EventRow> {
    return db.event.create({ data, select: eventSelect });
  }

  /** Events of one organization, newest event date first. */
  listEvents(organizationId: string): Promise<EventRow[]> {
    return this.prisma.event.findMany({
      where: { organizationId },
      orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: eventSelect,
    });
  }

  /**
   * Public announcements (BE-32): events flagged for announcements, dated strictly after
   * `afterDay` (a calendar day as midnight UTC, compared with the DATE column), of organizations
   * that are verified at the moment of the query. All three conditions are in one WHERE.
   * Nearest event first; created_at and id keep the order stable within a day. No limit.
   */
  listAnnouncements(afterDay: Date): Promise<AnnouncementRow[]> {
    return this.prisma.event.findMany({
      where: {
        showInAnnouncements: true,
        eventDate: { gt: afterDay },
        organization: { status: 'verified' },
      },
      orderBy: [{ eventDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        eventDate: true,
        level: true,
        subject: true,
        description: true,
        registrationUrl: true,
        registrationDeadline: true,
        organization: { select: { name: true } },
      },
    });
  }

  /** The event only if it belongs to this organization. */
  findOwnEvent(
    organizationId: string,
    eventId: string,
    db: DbClient = this.prisma,
  ): Promise<{ id: string } | null> {
    return db.event.findFirst({
      where: { id: eventId, organizationId },
      select: { id: true },
    });
  }

  async documentNumberExists(
    organizationId: string,
    documentNumber: string,
    db: DbClient = this.prisma,
  ): Promise<boolean> {
    const award = await db.award.findUnique({
      where: {
        organizationId_documentNumber: { organizationId, documentNumber },
      },
      select: { id: true },
    });
    return award !== null;
  }

  /**
   * New awards always start as `active` (the column default).
   * Returns null when the document number is already taken in this organization: the
   * UNIQUE (organization_id, document_number) index catches a race that the earlier check missed.
   */
  async createAward(
    data: NewAward,
    db: DbClient = this.prisma,
  ): Promise<OrganizationAwardRow | null> {
    try {
      return await db.award.create({ data, select: awardSelect });
    } catch (error: unknown) {
      // The only unique index an insert into awards can break (id is generated).
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return null;
      }
      throw error;
    }
  }

  /** FR-21: a review job for the AI worker. */
  async queueAiJob(awardId: string, db: DbClient = this.prisma): Promise<void> {
    await db.aiJob.create({ data: { awardId } });
  }

  /**
   * Locks the award row until the transaction ends (SELECT ... FOR UPDATE), then reads it.
   * A parallel edit or status change of the same award waits for this transaction.
   * Returns null for an unknown id.
   */
  async findAwardForUpdate(id: string, db: DbClient): Promise<AwardForUpdateRow | null> {
    const locked = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM awards WHERE id = ${id}::uuid FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    return db.award.findUnique({
      where: { id },
      select: {
        id: true,
        organizationId: true,
        eventId: true,
        place: true,
        documentNumber: true,
        status: true,
        event: { select: eventCoreSelect },
      },
    });
  }

  /**
   * Applies the changes and sets `corrected`, only while the award is `active` or `corrected`,
   * in one statement. `duplicate` when the UNIQUE (organization_id, document_number) index
   * rejects the new number (a race the earlier check missed).
   */
  async updateAwardIf(id: string, changes: AwardChanges, db: DbClient): Promise<AwardUpdateResult> {
    try {
      const result = await db.award.updateMany({
        where: { id, status: { in: ['active', 'corrected'] } },
        data: { ...changes, status: 'corrected' },
      });
      return result.count > 0 ? 'updated' : 'conflict';
    } catch (error: unknown) {
      // The only unique index an update of these columns can break.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return 'duplicate';
      }
      throw error;
    }
  }

  /** One award with the fields the organization may see. */
  findOrganizationAward(
    id: string,
    db: DbClient = this.prisma,
  ): Promise<OrganizationAwardRow | null> {
    return db.award.findUnique({ where: { id }, select: awardSelect });
  }

  /** Awards of one organization, newest first. */
  listAwards(organizationId: string): Promise<OrganizationAwardRow[]> {
    return this.prisma.award.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: awardSelect,
    });
  }
}
