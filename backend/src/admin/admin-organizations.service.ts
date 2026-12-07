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
import { canChangeOrganizationStatus } from './organization-status-transitions.js';

// BE-09, BE-22 (FR-2): the admin lists organizations and verifies, rejects, suspends or reinstates one.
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
   * PATCH /admin/organizations/:id. Only the transitions of §9.2 are allowed
   * (organization-status-transitions.ts): 404 for an unknown id, 409 for any other transition
   * (including the same status) or when a parallel request changed the status first.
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
      const previous = organization.status;
      if (!canChangeOrganizationStatus(previous, status)) {
        throw organizationStatusConflict();
      }
      // A parallel request may have changed the status after the read above.
      if (!(await this.repository.changeStatusIf(organizationId, previous, status, db))) {
        throw organizationStatusConflict();
      }
      await this.audit.record(
        {
          actorId: adminId,
          entity: 'organization',
          entityId: organizationId,
          action: 'status_change',
          before: { status: previous },
          after: { status },
        },
        db,
      );
      return { ...organization, status };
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
