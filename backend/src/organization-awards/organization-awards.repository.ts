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

export interface EventRow {
  id: string;
  title: string;
  eventDate: Date;
  level: EventLevel;
  subject: string;
}

export interface NewEvent {
  organizationId: string;
  title: string;
  eventDate: Date;
  level: EventLevel;
  subject: string;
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
  event: EventRow;
}

/** Fields PATCH /awards/:id may change; an absent key is left as it is. */
export interface AwardChanges {
  place?: number | null;
  documentNumber?: string;
  eventId?: string;
}

/** updated, or why not: the status is no longer editable, or the document number is taken. */
export type AwardUpdateResult = 'updated' | 'conflict' | 'duplicate';

const eventSelect = {
  id: true,
  title: true,
  eventDate: true,
  level: true,
  subject: true,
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
        event: { select: eventSelect },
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
