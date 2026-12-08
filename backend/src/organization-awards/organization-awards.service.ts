import { Injectable } from '@nestjs/common';
import { forbidden } from '../auth/auth.errors.js';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { type DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import { dateOnly } from './date-only.js';
import type {
  CreateAwardInput,
  CreateEventInput,
  OrganizationAward,
  OrganizationAwardsResponse,
  OrganizationEvent,
  OrganizationEventsResponse,
  UpdateAwardInput,
} from './organization-awards.contracts.js';
import {
  awardExists,
  awardNotFound,
  awardRevoked,
  eventNotFound,
  organizationNotVerified,
} from './organization-awards.errors.js';
import {
  type AwardChanges,
  type AwardForUpdateRow,
  type EventRow,
  type OrganizationAwardRow,
  OrganizationAwardsRepository,
} from './organization-awards.repository.js';
import { ParticipantResolver } from './participant-resolver.js';

/** Values of changed fields for audit_log before/after: never IIN, phone or names. */
type AuditValues = Record<string, string | number | boolean | null>;

// UC-2: a verified organization creates events and awards (FR-2 – FR-4, FR-21);
// UC-4 A1: it edits its own award (FR-5). Every create or update writes audit_log in the same transaction. Audit entries never contain
// IIN, phone or full name.
@Injectable()
export class OrganizationAwardsService {
  constructor(
    private readonly repository: OrganizationAwardsRepository,
    private readonly participants: ParticipantResolver,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  /** POST /events. */
  async createEvent(userId: string, input: CreateEventInput): Promise<OrganizationEvent> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const event = await this.transactions.run(async (db) => {
      const created = await this.repository.createEvent(
        {
          organizationId,
          title: input.title,
          eventDate: new Date(input.date),
          level: input.level,
          subject: input.subject,
          // Announcement fields (BE-32); absent ones are stored as NULL / false.
          description: input.description ?? null,
          registrationUrl: input.registrationUrl ?? null,
          // Same as eventDate: YYYY-MM-DD becomes midnight UTC, the DATE column keeps the day.
          registrationDeadline:
            input.registrationDeadline === undefined ? null : new Date(input.registrationDeadline),
          showInAnnouncements: input.showInAnnouncements,
        },
        db,
      );
      await this.audit.record(
        {
          actorId: userId,
          entity: 'event',
          entityId: created.id,
          action: 'create',
          after: eventAuditValues(created),
        },
        db,
      );
      return created;
    });
    return toOrganizationEvent(event);
  }

  /** GET /events. */
  async listEvents(userId: string): Promise<OrganizationEventsResponse> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const rows = await this.repository.listEvents(organizationId);
    return { events: rows.map(toOrganizationEvent) };
  }

  /** POST /events/:id/awards. Nothing is saved when any check fails. */
  async createAward(
    userId: string,
    eventId: string,
    input: CreateAwardInput,
  ): Promise<OrganizationAward> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const award = await this.transactions.run(async (db) => {
      if ((await this.repository.findOwnEvent(organizationId, eventId, db)) === null) {
        throw eventNotFound();
      }
      if (await this.repository.documentNumberExists(organizationId, input.documentNumber, db)) {
        throw awardExists();
      }
      // UC-2 steps 3-4: existing student by IIN hash, or a new `unclaimed` one (A4: 409 on mismatch).
      const studentId = await this.participants.findOrCreate(userId, input, db);
      const created = await this.repository.createAward(
        {
          organizationId,
          eventId,
          studentId,
          type: input.type,
          place: input.place,
          documentNumber: input.documentNumber,
          createdBy: userId,
        },
        db,
      );
      if (created === null) {
        throw awardExists();
      }
      await this.audit.record(
        {
          actorId: userId,
          entity: 'award',
          entityId: created.id,
          action: 'create',
          after: {
            eventId,
            studentId,
            type: created.type,
            place: created.place,
            documentNumber: created.documentNumber,
            status: created.status,
          },
        },
        db,
      );
      await this.repository.queueAiJob(created.id, db);
      return created;
    });
    return toOrganizationAward(award);
  }

  /** GET /awards. */
  async listAwards(userId: string): Promise<OrganizationAwardsResponse> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const rows = await this.repository.listAwards(organizationId);
    return { awards: rows.map(toOrganizationAward) };
  }

  /**
   * PATCH /awards/:id (UC-4 A1, FR-5, FR-21). The award row is locked for the whole transaction.
   * 404 unknown id, 403 another organization's award (A2), 409 revoked award (A4) or a taken
   * document number. A changed event title moves only this award to a new event with that title;
   * the other awards of the old event stay as they are. With nothing actually changed the award
   * is returned as it is, without audit entry or AI job.
   */
  async updateAward(
    userId: string,
    awardId: string,
    input: UpdateAwardInput,
  ): Promise<OrganizationAward> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const award = await this.transactions.run(async (db) => {
      const current = await this.repository.findAwardForUpdate(awardId, db);
      if (current === null) {
        throw awardNotFound();
      }
      if (current.organizationId !== organizationId) {
        throw forbidden();
      }
      if (current.status === 'revoked') {
        throw awardRevoked();
      }

      const changes: AwardChanges = {};
      const before: AuditValues = {};
      const after: AuditValues = {};

      if (input.place !== undefined && input.place !== current.place) {
        changes.place = input.place;
        before.place = current.place;
        after.place = input.place;
      }
      if (input.documentNumber !== undefined && input.documentNumber !== current.documentNumber) {
        if (await this.repository.documentNumberExists(organizationId, input.documentNumber, db)) {
          throw awardExists();
        }
        changes.documentNumber = input.documentNumber;
        before.documentNumber = current.documentNumber;
        after.documentNumber = input.documentNumber;
      }
      if (input.eventTitle !== undefined && input.eventTitle !== current.event.title) {
        const event = await this.copyEventWithTitle(userId, current, input.eventTitle, db);
        changes.eventId = event.id;
        before.eventId = current.eventId;
        before.eventTitle = current.event.title;
        after.eventId = event.id;
        after.eventTitle = event.title;
      }

      if (Object.keys(changes).length > 0) {
        const result = await this.repository.updateAwardIf(awardId, changes, db);
        if (result === 'conflict') {
          throw awardRevoked();
        }
        if (result === 'duplicate') {
          throw awardExists();
        }
        if (current.status !== 'corrected') {
          before.status = current.status;
          after.status = 'corrected';
        }
        await this.audit.record(
          { actorId: userId, entity: 'award', entityId: awardId, action: 'update', before, after },
          db,
        );
        await this.repository.queueAiJob(awardId, db);
      }

      const updated = await this.repository.findOrganizationAward(awardId, db);
      if (updated === null) {
        throw awardNotFound();
      }
      return updated;
    });
    return toOrganizationAward(award);
  }

  /** FR-2: 403 unless the user's organization is verified. Returns the organization id. */
  private async requireVerifiedOrganization(userId: string): Promise<string> {
    const organization = await this.repository.findOrganizationOfUser(userId);
    if (organization === null || organization.status !== 'verified') {
      throw organizationNotVerified();
    }
    return organization.id;
  }

  /**
   * A copy of the award's event (same date, level, subject) with a new title, with its audit entry.
   * The copy is not announced (BE-32): its announcement fields are NULL / false, and the
   * original event, announced or not, is left as it is.
   */
  private async copyEventWithTitle(
    userId: string,
    award: AwardForUpdateRow,
    title: string,
    db: DbClient,
  ): Promise<EventRow> {
    const event = await this.repository.createEvent(
      {
        organizationId: award.organizationId,
        title,
        eventDate: award.event.eventDate,
        level: award.event.level,
        subject: award.event.subject,
        description: null,
        registrationUrl: null,
        registrationDeadline: null,
        showInAnnouncements: false,
      },
      db,
    );
    await this.audit.record(
      {
        actorId: userId,
        entity: 'event',
        entityId: event.id,
        action: 'create',
        after: eventAuditValues(event),
      },
      db,
    );
    return event;
  }
}

function toOrganizationEvent(row: EventRow): OrganizationEvent {
  return {
    id: row.id,
    title: row.title,
    date: dateOnly(row.eventDate),
    level: row.level,
    subject: row.subject,
    description: row.description,
    registrationUrl: row.registrationUrl,
    registrationDeadline: row.registrationDeadline === null ? null : dateOnly(row.registrationDeadline),
    showInAnnouncements: row.showInAnnouncements,
  };
}

/**
 * after of an event/create audit entry. The free text of the description and the registration
 * link are not copied: the audit log is append-only and they could hold contact data (NFR-5),
 * so only whether they were filled in is recorded. The event row keeps the full values.
 */
function eventAuditValues(row: EventRow): AuditValues {
  return {
    title: row.title,
    date: dateOnly(row.eventDate),
    level: row.level,
    subject: row.subject,
    hasDescription: row.description !== null,
    hasRegistrationUrl: row.registrationUrl !== null,
    registrationDeadline: row.registrationDeadline === null ? null : dateOnly(row.registrationDeadline),
    showInAnnouncements: row.showInAnnouncements,
  };
}

function toOrganizationAward(row: OrganizationAwardRow): OrganizationAward {
  return {
    id: row.id,
    type: row.type,
    place: row.place,
    documentNumber: row.documentNumber,
    status: row.status,
    participantName: row.student.fullName,
    event: {
      id: row.event.id,
      title: row.event.title,
      date: dateOnly(row.event.eventDate),
    },
    createdAt: row.createdAt.toISOString(),
  };
}
