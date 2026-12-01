import { Injectable } from '@nestjs/common';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { StudentRepository } from '../auth/repositories/student.repository.js';
import {
  IdentityCrypto,
  normalizeName,
} from '../common/identity/identity-crypto.js';
import {
  type DbClient,
  TransactionRunner,
} from '../prisma/transaction-runner.js';
import type {
  CreateAwardInput,
  CreateEventInput,
  OrganizationAward,
  OrganizationAwardsResponse,
  OrganizationEvent,
  OrganizationEventsResponse,
} from './organization-awards.contracts.js';
import {
  awardExists,
  eventNotFound,
  organizationNotVerified,
  participantDataMismatch,
} from './organization-awards.errors.js';
import {
  type EventRow,
  type OrganizationAwardRow,
  OrganizationAwardsRepository,
} from './organization-awards.repository.js';

// UC-2: a verified organization creates events and awards (FR-2 – FR-4, FR-21).
// Every create writes audit_log in the same transaction. Audit entries never contain
// IIN, phone or full name.
@Injectable()
export class OrganizationAwardsService {
  constructor(
    private readonly repository: OrganizationAwardsRepository,
    private readonly students: StudentRepository,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
    private readonly crypto: IdentityCrypto,
  ) {}

  /** POST /events. */
  async createEvent(
    userId: string,
    input: CreateEventInput,
  ): Promise<OrganizationEvent> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const event = await this.transactions.run(async (db) => {
      const created = await this.repository.createEvent(
        {
          organizationId,
          title: input.title,
          eventDate: new Date(input.date),
          level: input.level,
          subject: input.subject,
        },
        db,
      );
      await this.audit.record(
        {
          actorId: userId,
          entity: 'event',
          entityId: created.id,
          action: 'create',
          after: {
            title: input.title,
            date: input.date,
            level: input.level,
            subject: input.subject,
          },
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
      if (
        (await this.repository.findOwnEvent(organizationId, eventId, db)) ===
        null
      ) {
        throw eventNotFound();
      }
      if (
        await this.repository.documentNumberExists(
          organizationId,
          input.documentNumber,
          db,
        )
      ) {
        throw awardExists();
      }
      const studentId = await this.findOrCreateStudent(userId, input, db);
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

  /** FR-2: 403 unless the user's organization is verified. Returns the organization id. */
  private async requireVerifiedOrganization(userId: string): Promise<string> {
    const organization = await this.repository.findOrganizationOfUser(userId);
    if (organization === null || organization.status !== 'verified') {
      throw organizationNotVerified();
    }
    return organization.id;
  }

  /**
   * UC-2 steps 3-4: finds the student by IIN hash, or creates an `unclaimed` record that the
   * student claims at registration. A known IIN with another name or phone is refused (A4).
   */
  private async findOrCreateStudent(
    userId: string,
    input: CreateAwardInput,
    db: DbClient,
  ): Promise<string> {
    const iinHash = this.crypto.hash('iin', input.iin);
    const phoneHash = this.crypto.hash('phone', input.phone);

    const existing = await this.students.findByIinHash(iinHash, db);
    if (existing !== null) {
      const sameParticipant =
        existing.phoneHash === phoneHash &&
        normalizeName(existing.fullName) === normalizeName(input.fullName);
      if (!sameParticipant) {
        throw participantDataMismatch();
      }
      return existing.id;
    }

    const created = await this.students.createUnclaimed(
      {
        iinHash,
        iinEncrypted: this.crypto.encrypt(input.iin),
        phoneHash,
        phoneEncrypted: this.crypto.encrypt(input.phone),
        fullName: input.fullName,
      },
      db,
    );
    await this.audit.record(
      {
        actorId: userId,
        entity: 'student',
        entityId: created.id,
        action: 'create',
        after: { status: 'unclaimed' },
      },
      db,
    );
    return created.id;
  }
}

// eventDate is a DATE column: Prisma gives midnight UTC, so the UTC day is the event day.
function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toOrganizationEvent(row: EventRow): OrganizationEvent {
  return {
    id: row.id,
    title: row.title,
    date: dateOnly(row.eventDate),
    level: row.level,
    subject: row.subject,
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
