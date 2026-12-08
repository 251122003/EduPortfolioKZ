import { Injectable } from '@nestjs/common';
import { type EventLevel, type OrgStatus, Prisma } from '../generated/prisma/client.js';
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

/** How many events the public organization page shows (FE-28). */
export const PUBLIC_EVENTS_LIMIT = 50;

/** A verified organization with only the fields its public page may show. */
export interface PublicOrganizationRow {
  id: string;
  name: string;
  type: string;
  contact: string;
  createdAt: Date;
  events: { title: string; subject: string; eventDate: Date; level: EventLevel }[];
}

/** One verified organization in the public list. */
export interface PublicOrganizationListRow {
  id: string;
  name: string;
  type: string;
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

  /**
   * A verified organization with its newest events (FE-28). Null for an unknown id and for a
   * pending, rejected or suspended organization. Fields are selected explicitly: no BIN, status,
   * users or awards.
   */
  findVerifiedById(id: string): Promise<PublicOrganizationRow | null> {
    return this.prisma.organization.findFirst({
      where: { id, status: 'verified' },
      select: {
        id: true,
        name: true,
        type: true,
        contact: true,
        createdAt: true,
        events: {
          orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
          take: PUBLIC_EVENTS_LIMIT,
          select: { title: true, subject: true, eventDate: true, level: true },
        },
      },
    });
  }

  /** Every verified organization by name (FE-28). */
  findVerified(): Promise<PublicOrganizationListRow[]> {
    return this.prisma.organization.findMany({
      where: { status: 'verified' },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, type: true },
    });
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
