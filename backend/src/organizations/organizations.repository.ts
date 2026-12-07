import { Injectable } from '@nestjs/common';
import { type OrgStatus, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

export interface NewOrganization {
  name: string;
  bin: string;
  type: string;
  contact: string;
}

export interface NewStaffUser {
  login: string;
  passwordHash: string;
  organizationId: string;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

// organizations and their staff accounts at registration (BE-21).
// Each insert can break only one unique index (ids are generated): organizations.bin and
// users.login. A broken one gives null, so the service knows which code to answer.
@Injectable()
export class OrganizationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** New organizations always start as `pending` (the column default). Null: the BIN is taken. */
  async createOrganization(
    data: NewOrganization,
    db: DbClient = this.prisma,
  ): Promise<{ id: string; status: OrgStatus } | null> {
    try {
      return await db.organization.create({ data, select: { id: true, status: true } });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        return null;
      }
      throw error;
    }
  }

  /** A staff account of the organization. Null: the login is taken. */
  async createStaffUser(
    data: NewStaffUser,
    db: DbClient = this.prisma,
  ): Promise<{ id: string } | null> {
    try {
      return await db.user.create({
        data: { ...data, role: 'organization' },
        select: { id: true },
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        return null;
      }
      throw error;
    }
  }
}
