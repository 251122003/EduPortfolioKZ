import { Injectable } from '@nestjs/common';
import type { GuardianRelation, Student } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/transaction-runner.js';
import type { LoginAccount } from './user.repository.js';

/** A student record an organization creates in UC-2, before the student has an account. */
export interface NewUnclaimedStudent {
  iinHash: string;
  iinEncrypted: Uint8Array<ArrayBuffer>;
  phoneHash: string;
  phoneEncrypted: Uint8Array<ArrayBuffer>;
  fullName: string;
}

/** Declared guardian consent of a student under 18 (FR-11). The name arrives already encrypted. */
export interface GuardianConsentRecord {
  fullNameEncrypted: Uint8Array<ArrayBuffer>;
  relation: GuardianRelation;
  consentAt: Date;
}

export interface NewClaimedStudent {
  userId: string;
  iinHash: string;
  iinEncrypted: Uint8Array<ArrayBuffer>;
  phoneHash: string;
  phoneEncrypted: Uint8Array<ArrayBuffer>;
  fullName: string;
}

// Column values for the guardian consent; nothing for an adult, so an existing value is never overwritten.
function guardianColumns(guardian: GuardianConsentRecord | null): {
  guardianConsentAt?: Date;
  guardianRelation?: GuardianRelation;
  guardianFullNameEncrypted?: Uint8Array<ArrayBuffer>;
} {
  if (guardian === null) {
    return {};
  }
  return {
    guardianConsentAt: guardian.consentAt,
    guardianRelation: guardian.relation,
    guardianFullNameEncrypted: guardian.fullNameEncrypted,
  };
}

// students table. Looks records up only by HMAC hashes, never by plain IIN or phone.
@Injectable()
export class StudentRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByIinHash(iinHash: string, db: DbClient = this.prisma): Promise<Student | null> {
    return db.student.findUnique({ where: { iinHash } });
  }

  async isIinClaimed(iinHash: string, db: DbClient = this.prisma): Promise<boolean> {
    const student = await db.student.findFirst({
      where: { iinHash, userId: { not: null } },
      select: { id: true },
    });
    return student !== null;
  }

  async isPhoneClaimed(phoneHash: string, db: DbClient = this.prisma): Promise<boolean> {
    const student = await db.student.findFirst({
      where: { phoneHash, userId: { not: null } },
      select: { id: true },
    });
    return student !== null;
  }

  /** The account that claimed this phone (one per phone: partial unique index in migration.sql). */
  async findAccountByPhoneHash(
    phoneHash: string,
    db: DbClient = this.prisma,
  ): Promise<LoginAccount | null> {
    const student = await db.student.findFirst({
      where: { phoneHash, userId: { not: null } },
      select: { user: { select: { id: true, role: true, passwordHash: true } } },
    });
    return student?.user ?? null;
  }

  claim(
    id: string,
    userId: string,
    guardian: GuardianConsentRecord | null,
    db: DbClient = this.prisma,
  ): Promise<Student> {
    return db.student.update({
      where: { id },
      data: { userId, status: 'claimed', ...guardianColumns(guardian) },
    });
  }

  createClaimed(
    data: NewClaimedStudent,
    guardian: GuardianConsentRecord | null,
    db: DbClient = this.prisma,
  ): Promise<Student> {
    return db.student.create({ data: { ...data, status: 'claimed', ...guardianColumns(guardian) } });
  }

  createUnclaimed(data: NewUnclaimedStudent, db: DbClient = this.prisma): Promise<Student> {
    return db.student.create({ data: { ...data, status: 'unclaimed' } });
  }
}
