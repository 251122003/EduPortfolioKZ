import { Injectable } from '@nestjs/common';
import { forbidden } from '../auth/auth.errors.js';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { IdentityCrypto } from '../common/identity/identity-crypto.js';
import type { ChangeRequestType } from '../generated/prisma/client.js';
import {
  awardNotFound,
  awardRevoked,
  organizationNotVerified,
} from '../organization-awards/organization-awards.errors.js';
import { OrganizationAwardsRepository } from '../organization-awards/organization-awards.repository.js';
import { ParticipantResolver } from '../organization-awards/participant-resolver.js';
import { type DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import {
  type AdminChangeRequest,
  type AdminChangeRequestsResponse,
  type ChangeIinInput,
  type ChangeRequestTypeName,
  changeIinPayloadSchema,
  type CreateChangeRequestInput,
  type OrganizationChangeRequest,
  type OrganizationChangeRequestsResponse,
  type ReviewChangeRequestInput,
} from './change-requests.contracts.js';
import {
  changeRequestNotFound,
  changeRequestPending,
  changeRequestStatusConflict,
  sameIin,
} from './change-requests.errors.js';
import {
  type AdminChangeRequestRow,
  type ChangeRequestForReviewRow,
  ChangeRequestsRepository,
  type OrganizationChangeRequestRow,
} from './change-requests.repository.js';

// BE-26 (UC-4, FR-6, §9.5): an organization asks for a global change of its own award, the Admin
// approves or rejects it. An approved request is applied in the same transaction as the decision.
// Every write has its audit entry; no entry, answer or log line contains IIN, phone or full name.
// Awards are never deleted (FR-19): they only change status or student.
@Injectable()
export class ChangeRequestsService {
  constructor(
    private readonly repository: ChangeRequestsRepository,
    private readonly awards: OrganizationAwardsRepository,
    private readonly participants: ParticipantResolver,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
    private readonly crypto: IdentityCrypto,
  ) {}

  /**
   * POST /change-requests. The award row is locked for the whole transaction. 404 unknown award,
   * 403 another organization's award (A2), 409 revoked award (A4) or a pending request already
   * exists; for `change_iin` 409 when the IIN is the same or the participant data does not match.
   */
  async create(
    userId: string,
    input: CreateChangeRequestInput,
  ): Promise<OrganizationChangeRequest> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const row = await this.transactions.run(async (db) => {
      const award = await this.awards.findAwardForUpdate(input.awardId, db);
      if (award === null) {
        throw awardNotFound();
      }
      if (award.organizationId !== organizationId) {
        throw forbidden();
      }
      if (award.status === 'revoked') {
        throw awardRevoked();
      }
      if (await this.repository.hasPending(input.awardId, db)) {
        throw changeRequestPending();
      }

      let payloadEncrypted: Uint8Array<ArrayBuffer> | null = null;
      if (input.type === 'change_iin') {
        await this.checkNewParticipant(input.awardId, input.payload, db);
        payloadEncrypted = this.crypto.encrypt(JSON.stringify(input.payload));
      }

      const created = await this.repository.create(
        {
          awardId: input.awardId,
          requestedBy: userId,
          type: input.type,
          reason: input.reason,
          payloadEncrypted,
        },
        db,
      );
      if (created === 'pending_exists') {
        throw changeRequestPending();
      }
      await this.audit.record(
        {
          actorId: userId,
          entity: 'change_request',
          entityId: created.id,
          action: 'create',
          after: { awardId: input.awardId, type: input.type, status: 'pending' },
        },
        db,
      );
      return created;
    });
    return toOrganizationChangeRequest(row);
  }

  /** GET /change-requests: requests for the awards of the user's organization. */
  async listOwn(userId: string): Promise<OrganizationChangeRequestsResponse> {
    const organizationId = await this.requireVerifiedOrganization(userId);
    const rows = await this.repository.listForOrganization(organizationId);
    return { changeRequests: rows.map(toOrganizationChangeRequest) };
  }

  /** GET /admin/change-requests. */
  async listAll(): Promise<AdminChangeRequestsResponse> {
    const rows = await this.repository.listAll();
    return { changeRequests: rows.map(toAdminChangeRequest) };
  }

  /**
   * PATCH /admin/change-requests/:id. Only from `pending` (409 otherwise). Reject leaves the award
   * as it is (A3); approve applies the change first, so any failure keeps the request `pending`.
   */
  async review(
    adminId: string,
    id: string,
    input: ReviewChangeRequestInput,
  ): Promise<AdminChangeRequest> {
    const row = await this.transactions.run(async (db) => {
      const request = await this.repository.findForReview(id, db);
      if (request === null) {
        throw changeRequestNotFound();
      }
      if (request.status !== 'pending') {
        throw changeRequestStatusConflict();
      }
      if (input.decision === 'approve') {
        await this.apply(adminId, request, db);
      }

      const status = input.decision === 'approve' ? 'approved' : 'rejected';
      const reviewComment = input.comment ?? null;
      const decided = await this.repository.decideIfPending(
        id,
        { status, reviewedBy: adminId, reviewComment },
        db,
      );
      if (!decided) {
        throw changeRequestStatusConflict();
      }
      await this.audit.record(
        {
          actorId: adminId,
          entity: 'change_request',
          entityId: id,
          action: 'status_change',
          before: { status: 'pending' },
          after: { status, reviewComment },
        },
        db,
      );

      const view = await this.repository.findAdminView(id, db);
      if (view === null) {
        throw changeRequestNotFound();
      }
      return view;
    });
    return toAdminChangeRequest(row);
  }

  /** Applies an approved request to its award (§9.1), under a row lock, with the audit entry. */
  private async apply(
    adminId: string,
    request: ChangeRequestForReviewRow,
    db: DbClient,
  ): Promise<void> {
    const award = await this.awards.findAwardForUpdate(request.awardId, db);
    if (award === null) {
      throw awardNotFound();
    }
    if (award.status === 'revoked') {
      throw awardRevoked();
    }

    if (request.type === 'revoke') {
      if (!(await this.repository.revokeAwardIf(award.id, db))) {
        throw awardRevoked();
      }
      await this.audit.record(
        {
          actorId: adminId,
          entity: 'award',
          entityId: award.id,
          action: 'status_change',
          before: { status: award.status },
          after: { status: 'revoked', changeRequestId: request.id },
        },
        db,
      );
      return;
    }

    const participant = this.decryptPayload(request);
    const current = await this.checkNewParticipant(award.id, participant, db);
    // An existing student by IIN hash, or a new `unclaimed` one, exactly as at award creation.
    const studentId = await this.participants.findOrCreate(adminId, participant, db);
    if (!(await this.repository.moveAwardIf(award.id, studentId, db))) {
      throw awardRevoked();
    }
    await this.audit.record(
      {
        actorId: adminId,
        entity: 'award',
        entityId: award.id,
        action: 'update',
        before: { studentId: current.studentId, status: award.status },
        after: { studentId, status: 'corrected', changeRequestId: request.id },
      },
      db,
    );
  }

  /**
   * 409 SAME_IIN when the award already belongs to this IIN; 409 PARTICIPANT_DATA_MISMATCH when the
   * IIN is known with another name or phone. Writes nothing. Returns the award's current student.
   */
  private async checkNewParticipant(
    awardId: string,
    participant: ChangeIinInput,
    db: DbClient,
  ): Promise<{ studentId: string }> {
    const current = await this.repository.findAwardStudent(awardId, db);
    if (current === null) {
      throw awardNotFound();
    }
    if (current.iinHash === this.crypto.hash('iin', participant.iin)) {
      throw sameIin();
    }
    await this.participants.lookup(participant, db);
    return { studentId: current.studentId };
  }

  /** The participant of a `change_iin` request, decrypted in memory only. */
  private decryptPayload(request: ChangeRequestForReviewRow): ChangeIinInput {
    if (request.payloadEncrypted === null) {
      throw new Error('change_iin request without payload');
    }
    const parsed = changeIinPayloadSchema.safeParse(
      JSON.parse(this.crypto.decrypt(request.payloadEncrypted)) as unknown,
    );
    if (!parsed.success) {
      // The message never contains the payload.
      throw new Error('change_iin payload has an unknown shape');
    }
    return parsed.data;
  }

  /** FR-2: 403 unless the user's organization is verified. Returns the organization id. */
  private async requireVerifiedOrganization(userId: string): Promise<string> {
    const organization = await this.awards.findOrganizationOfUser(userId);
    if (organization === null || organization.status !== 'verified') {
      throw organizationNotVerified();
    }
    return organization.id;
  }
}

// eventDate is a DATE column: Prisma gives midnight UTC, so the UTC day is the event day.
function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** The repository reads only `revoke` and `change_iin` rows. */
function toTypeName(type: ChangeRequestType): ChangeRequestTypeName {
  if (type === 'merge_duplicates') {
    throw new Error('Unsupported change request type');
  }
  return type;
}

function toOrganizationChangeRequest(row: OrganizationChangeRequestRow): OrganizationChangeRequest {
  return {
    id: row.id,
    type: toTypeName(row.type),
    status: row.status,
    reason: row.reason,
    reviewComment: row.reviewComment,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    award: {
      id: row.award.id,
      documentNumber: row.award.documentNumber,
      status: row.award.status,
      event: { title: row.award.event.title, date: dateOnly(row.award.event.eventDate) },
    },
  };
}

function toAdminChangeRequest(row: AdminChangeRequestRow): AdminChangeRequest {
  return {
    id: row.id,
    type: toTypeName(row.type),
    status: row.status,
    reason: row.reason,
    reviewComment: row.reviewComment,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    organization: { name: row.award.event.organization.name },
    award: {
      documentNumber: row.award.documentNumber,
      type: row.award.type,
      place: row.award.place,
      status: row.award.status,
      event: {
        title: row.award.event.title,
        date: dateOnly(row.award.event.eventDate),
        level: row.award.event.level,
      },
    },
  };
}
