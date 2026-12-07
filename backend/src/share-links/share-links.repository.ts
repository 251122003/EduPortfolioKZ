import { Injectable } from '@nestjs/common';
import type { AwardStatus, AwardType, EventLevel, OrgStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

export interface NewShareLink {
  studentId: string;
  tokenHash: string;
  expiresAt: Date;
  awardIds: string[];
}

export interface ShareLinkRow {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  awards: { awardId: string }[];
}

/** What the public page needs. Selected field by field: no IIN, phone, hashes or ids. */
export interface VerificationRow {
  studentId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  student: { fullName: string };
  awards: {
    award: {
      studentId: string;
      type: AwardType;
      place: number | null;
      documentNumber: string;
      status: AwardStatus;
      createdAt: Date;
      event: {
        title: string;
        subject: string;
        eventDate: Date;
        level: EventLevel;
        organization: { name: string; status: OrgStatus };
      };
    };
  }[];
}

// share_links and share_link_awards (UC-3). Links are found by the SHA-256 hash of the token,
// never by the token itself, which is not stored.
@Injectable()
export class ShareLinksRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findStudentIdByUserId(userId: string): Promise<string | null> {
    const student = await this.prisma.student.findUnique({
      where: { userId },
      select: { id: true },
    });
    return student?.id ?? null;
  }

  /** FR-11: what the guardian-consent check needs. The encrypted IIN never leaves the server. */
  findGuardianConsent(
    studentId: string,
  ): Promise<{ guardianConsentAt: Date | null; iinEncrypted: Uint8Array } | null> {
    return this.prisma.student.findUnique({
      where: { id: studentId },
      select: { guardianConsentAt: true, iinEncrypted: true },
    });
  }

  /** The ids among `awardIds` that belong to the student and are not revoked. */
  async findShareableAwardIds(
    studentId: string,
    awardIds: string[],
    db: DbClient = this.prisma,
  ): Promise<string[]> {
    const awards = await db.award.findMany({
      where: { id: { in: awardIds }, studentId, status: { not: 'revoked' } },
      select: { id: true },
    });
    return awards.map((award) => award.id);
  }

  /** The link and its share_link_awards rows in one insert. */
  createLink(
    data: NewShareLink,
    db: DbClient = this.prisma,
  ): Promise<{ id: string; expiresAt: Date }> {
    return db.shareLink.create({
      data: {
        studentId: data.studentId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
        awards: { create: data.awardIds.map((awardId) => ({ awardId })) },
      },
      select: { id: true, expiresAt: true },
    });
  }

  /** Links of one student, newest first. */
  listLinks(studentId: string): Promise<ShareLinkRow[]> {
    return this.prisma.shareLink.findMany({
      where: { studentId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
        awards: { select: { awardId: true }, orderBy: { awardId: 'asc' } },
      },
    });
  }

  /** The link only if it belongs to this student. */
  findOwnLink(
    studentId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<{ id: string; expiresAt: Date; revokedAt: Date | null } | null> {
    return db.shareLink.findFirst({
      where: { id, studentId },
      select: { id: true, expiresAt: true, revokedAt: true },
    });
  }

  /** Sets revoked_at once. Returns false when the link was already revoked. */
  async revoke(id: string, now: Date, db: DbClient = this.prisma): Promise<boolean> {
    const { count } = await db.shareLink.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now },
    });
    return count === 1;
  }

  findByTokenHash(tokenHash: string): Promise<VerificationRow | null> {
    return this.prisma.shareLink.findUnique({
      where: { tokenHash },
      select: {
        studentId: true,
        expiresAt: true,
        revokedAt: true,
        student: { select: { fullName: true } },
        awards: {
          select: {
            award: {
              select: {
                studentId: true,
                type: true,
                place: true,
                documentNumber: true,
                status: true,
                createdAt: true,
                event: {
                  select: {
                    title: true,
                    subject: true,
                    eventDate: true,
                    level: true,
                    organization: { select: { name: true, status: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
  }
}
