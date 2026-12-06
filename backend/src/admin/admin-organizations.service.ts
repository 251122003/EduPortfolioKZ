import { Injectable } from '@nestjs/common';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { TransactionRunner } from '../prisma/transaction-runner.js';
import type {
  AdminOrganization,
  AdminOrganizationsResponse,
  OrgStatusName,
} from './admin-organizations.contracts.js';
import { organizationNotFound, organizationStatusConflict } from './admin-organizations.errors.js';
import {
  type AdminOrganizationRow,
  AdminOrganizationsRepository,
} from './admin-organizations.repository.js';

// BE-09 (reduced FR-2): the admin lists organizations and verifies a pending one.
// The status change and its audit entry are written in one transaction.
@Injectable()
export class AdminOrganizationsService {
  constructor(
    private readonly repository: AdminOrganizationsRepository,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  /** GET /admin/organizations. */
  async listOrganizations(): Promise<AdminOrganizationsResponse> {
    const rows = await this.repository.listOrganizations();
    return { organizations: rows.map(toAdminOrganization) };
  }

  /**
   * PATCH /admin/organizations/:id. Only pending -> verified is allowed:
   * 404 for an unknown id, 409 for any other transition (including a repeated one).
   */
  async updateStatus(
    adminId: string,
    organizationId: string,
    status: OrgStatusName,
  ): Promise<AdminOrganization> {
    const updated = await this.transactions.run(async (db) => {
      const organization = await this.repository.findById(organizationId, db);
      if (organization === null) {
        throw organizationNotFound();
      }
      if (organization.status !== 'pending' || status !== 'verified') {
        throw organizationStatusConflict();
      }
      // A parallel request may have verified it after the read above.
      if (!(await this.repository.verifyIfPending(organizationId, db))) {
        throw organizationStatusConflict();
      }
      await this.audit.record(
        {
          actorId: adminId,
          entity: 'organization',
          entityId: organizationId,
          action: 'status_change',
          before: { status: 'pending' },
          after: { status: 'verified' },
        },
        db,
      );
      return { ...organization, status: 'verified' as const };
    });
    return toAdminOrganization(updated);
  }
}

function toAdminOrganization(row: AdminOrganizationRow): AdminOrganization {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}
