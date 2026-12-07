import { Inject, Injectable } from '@nestjs/common';
import { notSignedIn } from '../auth/auth.errors.js';
import { CLOCK, type Clock } from '../auth/clock.js';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { IdentityCrypto } from '../common/identity/identity-crypto.js';
import { isMinor } from '../common/identity/iin.js';
import { TransactionRunner } from '../prisma/transaction-runner.js';
import { APP_BASE_URL } from './app-base-url.js';
import type {
  CreateShareLinkInput,
  ShareLinkCreatedResponse,
  ShareLinkStatusName,
  StudentShareLink,
  StudentShareLinksResponse,
  VerificationAward,
  VerificationResponse,
} from './share-links.contracts.js';
import {
  awardsNotShareable,
  guardianConsentRequired,
  shareLinkGone,
  shareLinkNotFound,
} from './share-links.errors.js';
import {
  type ShareLinkRow,
  ShareLinksRepository,
  type VerificationRow,
} from './share-links.repository.js';
import { generateShareToken, hashShareToken } from './share-token.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// UC-3 (FR-13 – FR-17): a student shares chosen awards through a secret link, a verifier opens it.
// The token is returned once and never stored; audit entries never contain it or its hash.
@Injectable()
export class ShareLinksService {
  constructor(
    private readonly repository: ShareLinksRepository,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
    private readonly crypto: IdentityCrypto,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_BASE_URL) private readonly baseUrl: string,
  ) {}

  /** POST /me/share-links. */
  async create(userId: string, input: CreateShareLinkInput): Promise<ShareLinkCreatedResponse> {
    const studentId = await this.requireStudent(userId);
    await this.requireGuardianConsent(studentId);
    const token = generateShareToken();
    const expiresAt = new Date(this.clock().getTime() + input.expiresInDays * DAY_MS);

    const link = await this.transactions.run(async (db) => {
      const shareable = await this.repository.findShareableAwardIds(studentId, input.awardIds, db);
      if (shareable.length !== input.awardIds.length) {
        throw awardsNotShareable();
      }
      const created = await this.repository.createLink(
        { studentId, tokenHash: hashShareToken(token), expiresAt, awardIds: input.awardIds },
        db,
      );
      await this.audit.record(
        {
          actorId: userId,
          entity: 'share_link',
          entityId: created.id,
          action: 'create',
          after: { awardIds: input.awardIds, expiresAt: created.expiresAt.toISOString() },
        },
        db,
      );
      return created;
    });

    return {
      id: link.id,
      url: `${this.baseUrl}/v/${token}`,
      expiresAt: link.expiresAt.toISOString(),
    };
  }

  /** GET /me/share-links. */
  async list(userId: string): Promise<StudentShareLinksResponse> {
    const studentId = await this.requireStudent(userId);
    const now = this.clock();
    const rows = await this.repository.listLinks(studentId);
    return { links: rows.map((row) => toStudentShareLink(row, now)) };
  }

  /**
   * DELETE /me/share-links/:id. A revoked or expired link is terminal (§9.4):
   * the answer is the same, but nothing changes and no audit entry is written.
   */
  async revoke(userId: string, linkId: string): Promise<void> {
    const studentId = await this.requireStudent(userId);
    const now = this.clock();
    await this.transactions.run(async (db) => {
      const link = await this.repository.findOwnLink(studentId, linkId, db);
      if (link === null) {
        throw shareLinkNotFound();
      }
      if (statusOf(link, now) !== 'active') {
        return;
      }
      if (await this.repository.revoke(link.id, now, db)) {
        await this.audit.record(
          {
            actorId: userId,
            entity: 'share_link',
            entityId: link.id,
            action: 'revoke',
            before: { revokedAt: null },
            after: { revokedAt: now.toISOString() },
          },
          db,
        );
      }
    });
  }

  /** GET /v/:token (public). */
  async verify(token: string): Promise<VerificationResponse> {
    const link = await this.repository.findByTokenHash(hashShareToken(token));
    if (link === null) {
      throw shareLinkNotFound();
    }
    if (statusOf(link, this.clock()) !== 'active') {
      throw shareLinkGone();
    }
    return toVerificationResponse(link);
  }

  /** A student account without a student record is treated as signed out (as GET /me/awards). */
  private async requireStudent(userId: string): Promise<string> {
    const studentId = await this.repository.findStudentIdByUserId(userId);
    if (studentId === null) {
      throw notSignedIn();
    }
    return studentId;
  }

  /**
   * FR-11, UC-1 A6: a student under 18 without guardian consent cannot share awards.
   * The IIN is decrypted only when no consent is stored, kept in memory and never logged.
   */
  private async requireGuardianConsent(studentId: string): Promise<void> {
    const student = await this.repository.findGuardianConsent(studentId);
    if (student === null || student.guardianConsentAt !== null) {
      return;
    }
    if (isMinor(this.crypto.decrypt(student.iinEncrypted), this.clock())) {
      throw guardianConsentRequired();
    }
  }
}

function statusOf(
  link: { expiresAt: Date; revokedAt: Date | null },
  now: Date,
): ShareLinkStatusName {
  if (link.revokedAt !== null) {
    return 'revoked';
  }
  return link.expiresAt.getTime() <= now.getTime() ? 'expired' : 'active';
}

function toStudentShareLink(row: ShareLinkRow, now: Date): StudentShareLink {
  return {
    id: row.id,
    status: statusOf(row, now),
    awardIds: row.awards.map((award) => award.awardId),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}

function toVerificationResponse(link: VerificationRow): VerificationResponse {
  const awards = link.awards
    .map((item) => item.award)
    // An award moved to another student (approved IIN change) is no longer this student's.
    .filter((award) => award.studentId === link.studentId)
    // Newest event first, then newest record first (as GET /me/awards).
    .sort(
      (a, b) =>
        b.event.eventDate.getTime() - a.event.eventDate.getTime() ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .map((award): VerificationAward => ({
      type: award.type,
      place: award.place,
      documentNumber: award.documentNumber,
      status: award.status,
      event: {
        title: award.event.title,
        subject: award.event.subject,
        // eventDate is a DATE column: Prisma gives midnight UTC, so the UTC day is the event day.
        date: award.event.eventDate.toISOString().slice(0, 10),
        level: award.event.level,
      },
      organization: {
        name: award.event.organization.name,
        status: award.event.organization.status,
      },
    }));
  return {
    studentName: link.student.fullName,
    expiresAt: link.expiresAt.toISOString(),
    awards,
  };
}
