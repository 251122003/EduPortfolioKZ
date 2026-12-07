import { Injectable } from '@nestjs/common';
import {
  type AwardStatus,
  type AwardType,
  type ChangeRequestStatus,
  type ChangeRequestType,
  type EventLevel,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

/** Types the API works with; `merge_duplicates` rows are never read (BE-26 limitation). */
const supportedTypes: ChangeRequestType[] = ['revoke', 'change_iin'];

interface ChangeRequestBaseRow {
  id: string;
  type: ChangeRequestType;
  status: ChangeRequestStatus;
  reason: string;
  reviewComment: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
}

/** A change request as its organization sees it. No payload and no student fields. */
export interface OrganizationChangeRequestRow extends ChangeRequestBaseRow {
  award: {
    id: string;
    documentNumber: string;
    status: AwardStatus;
    event: { title: string; eventDate: Date };
  };
}

/** A change request as the admin sees it. No payload, no student fields, no award id. */
export interface AdminChangeRequestRow extends ChangeRequestBaseRow {
  award: {
    documentNumber: string;
    type: AwardType;
    place: number | null;
    status: AwardStatus;
    event: {
      title: string;
      eventDate: Date;
      level: EventLevel;
      organization: { name: string };
    };
  };
}

/** A change request locked for the Admin decision, with its encrypted payload (never returned). */
export interface ChangeRequestForReviewRow {
  id: string;
  awardId: string;
  type: ChangeRequestType;
  status: ChangeRequestStatus;
  payloadEncrypted: Uint8Array | null;
}

export interface NewChangeRequest {
  awardId: string;
  requestedBy: string;
  type: 'revoke' | 'change_iin';
  reason: string;
  payloadEncrypted: Uint8Array<ArrayBuffer> | null;
}

export interface ChangeRequestDecision {
  status: 'approved' | 'rejected';
  reviewedBy: string;
  reviewComment: string | null;
}

const baseSelect = {
  id: true,
  type: true,
  status: true,
  reason: true,
  reviewComment: true,
  createdAt: true,
  reviewedAt: true,
} as const;

const organizationSelect = {
  ...baseSelect,
  award: {
    select: {
      id: true,
      documentNumber: true,
      status: true,
      event: { select: { title: true, eventDate: true } },
    },
  },
} as const;

const adminSelect = {
  ...baseSelect,
  award: {
    select: {
      documentNumber: true,
      type: true,
      place: true,
      status: true,
      event: {
        select: {
          title: true,
          eventDate: true,
          level: true,
          organization: { select: { name: true } },
        },
      },
    },
  },
} as const;

// change_requests (BE-26, UC-4, FR-6) and the award writes of an approved request.
// Every read selects fields explicitly, so IIN, phone, names and the payload never leave the database.
@Injectable()
export class ChangeRequestsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The award's current student: id (for the audit entry) and IIN hash (to refuse a change to the
   * same IIN). Nothing else of the student is read.
   */
  async findAwardStudent(
    awardId: string,
    db: DbClient,
  ): Promise<{ studentId: string; iinHash: string } | null> {
    const award = await db.award.findUnique({
      where: { id: awardId },
      select: { studentId: true, student: { select: { iinHash: true } } },
    });
    return award === null ? null : { studentId: award.studentId, iinHash: award.student.iinHash };
  }

  async hasPending(awardId: string, db: DbClient): Promise<boolean> {
    const found = await db.changeRequest.findFirst({
      where: { awardId, status: 'pending' },
      select: { id: true },
    });
    return found !== null;
  }

  /**
   * Saves a `pending` request. `pending_exists` when the partial UNIQUE index
   * change_requests_one_pending_per_award catches a parallel request the earlier check missed.
   */
  async create(
    data: NewChangeRequest,
    db: DbClient,
  ): Promise<OrganizationChangeRequestRow | 'pending_exists'> {
    try {
      return await db.changeRequest.create({ data, select: organizationSelect });
    } catch (error: unknown) {
      // The only unique index an insert into change_requests can break (id is generated).
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return 'pending_exists';
      }
      throw error;
    }
  }

  /** Requests for the awards of one organization, newest first. */
  listForOrganization(organizationId: string): Promise<OrganizationChangeRequestRow[]> {
    return this.prisma.changeRequest.findMany({
      where: { type: { in: supportedTypes }, award: { organizationId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: organizationSelect,
    });
  }

  /** All requests. PostgreSQL sorts an enum in declaration order, so `pending` comes first. */
  listAll(): Promise<AdminChangeRequestRow[]> {
    return this.prisma.changeRequest.findMany({
      where: { type: { in: supportedTypes } },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: adminSelect,
    });
  }

  findAdminView(id: string, db: DbClient = this.prisma): Promise<AdminChangeRequestRow | null> {
    return db.changeRequest.findUnique({ where: { id }, select: adminSelect });
  }

  /**
   * Locks the request row until the transaction ends (SELECT ... FOR UPDATE), then reads it.
   * A parallel decision about the same request waits for this transaction. Null for an unknown id.
   */
  async findForReview(id: string, db: DbClient): Promise<ChangeRequestForReviewRow | null> {
    const locked = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM change_requests WHERE id = ${id}::uuid FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    return db.changeRequest.findFirst({
      where: { id, type: { in: supportedTypes } },
      select: { id: true, awardId: true, type: true, status: true, payloadEncrypted: true },
    });
  }

  /**
   * Records the decision only while the request is `pending`, in one statement, and clears the
   * encrypted payload. Returns false when another request decided it first.
   */
  async decideIfPending(
    id: string,
    decision: ChangeRequestDecision,
    db: DbClient,
  ): Promise<boolean> {
    const result = await db.changeRequest.updateMany({
      where: { id, status: 'pending' },
      data: { ...decision, reviewedAt: new Date(), payloadEncrypted: null },
    });
    return result.count > 0;
  }

  /** An approved revoke: `revoked`, only while the award is `active` or `corrected`. */
  async revokeAwardIf(awardId: string, db: DbClient): Promise<boolean> {
    const result = await db.award.updateMany({
      where: { id: awardId, status: { in: ['active', 'corrected'] } },
      data: { status: 'revoked' },
    });
    return result.count > 0;
  }

  /** An approved change of IIN: the award moves to the student and becomes `corrected`. */
  async moveAwardIf(awardId: string, studentId: string, db: DbClient): Promise<boolean> {
    const result = await db.award.updateMany({
      where: { id: awardId, status: { in: ['active', 'corrected'] } },
      data: { studentId, status: 'corrected' },
    });
    return result.count > 0;
  }
}
