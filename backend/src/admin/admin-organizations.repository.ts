import { Injectable } from '@nestjs/common';
import type { OrgStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DbClient } from '../prisma/transaction-runner.js';

/** An organization row with only the fields the admin list shows: no BIN, type or contact. */
export interface AdminOrganizationRow {
  id: string;
  name: string;
  status: OrgStatus;
  createdAt: Date;
}

const organizationSelect = {
  id: true,
  name: true,
  status: true,
  createdAt: true,
} as const;

// organizations as the admin works with them (BE-09).
// Every read selects fields explicitly, so BIN and contact never leave the database.
@Injectable()
export class AdminOrganizationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * All organizations. PostgreSQL sorts an enum in declaration order, so `pending` comes first;
   * inside one status the newest comes first.
   */
  listOrganizations(): Promise<AdminOrganizationRow[]> {
    return this.prisma.organization.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: organizationSelect,
    });
  }

  findById(id: string, db: DbClient = this.prisma): Promise<AdminOrganizationRow | null> {
    return db.organization.findUnique({ where: { id }, select: organizationSelect });
  }

  /**
   * Sets `to` only while the row still has the status `from`, in one statement.
   * Returns false when another request changed the status first.
   */
  async changeStatusIf(
    id: string,
    from: OrgStatus,
    to: OrgStatus,
    db: DbClient = this.prisma,
  ): Promise<boolean> {
    const result = await db.organization.updateMany({
      where: { id, status: from },
      data: { status: to },
    });
    return result.count > 0;
  }
}
