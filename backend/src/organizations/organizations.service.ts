import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { TransactionRunner } from '../prisma/transaction-runner.js';
import type {
  OrganizationRegisteredResponse,
  RegisterOrganizationInput,
} from './organizations.contracts.js';
import { loginExists, organizationBinExists } from './organizations.errors.js';
import { OrganizationsRepository } from './organizations.repository.js';

// FR-1 (BE-21): an organization registers itself with its first staff account.
// The organization starts as `pending`; FR-2 limits are enforced by the event and award endpoints.
@Injectable()
export class OrganizationsService {
  constructor(
    private readonly repository: OrganizationsRepository,
    private readonly audit: AuditLogRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  /** POST /organizations. 409 when the BIN or the email is taken; nothing is saved then. */
  async register(input: RegisterOrganizationInput): Promise<OrganizationRegisteredResponse> {
    // Hashed before the transaction, so the transaction stays short.
    const passwordHash = await argon2.hash(input.password);

    const organizationId = await this.transactions.run(async (db) => {
      const organization = await this.repository.createOrganization(
        { name: input.name, bin: input.bin, type: input.type, contact: input.contact },
        db,
      );
      if (organization === null) {
        throw organizationBinExists();
      }
      const user = await this.repository.createStaffUser(
        { login: input.email, passwordHash, organizationId: organization.id },
        db,
      );
      if (user === null) {
        // Thrown inside the transaction: the organization row is rolled back.
        throw loginExists();
      }
      // No password, hash, email or contact in the audit log.
      await this.audit.record(
        {
          actorId: user.id,
          entity: 'organization',
          entityId: organization.id,
          action: 'create',
          after: {
            name: input.name,
            bin: input.bin,
            type: input.type,
            status: organization.status,
          },
        },
        db,
      );
      await this.audit.record(
        {
          actorId: user.id,
          entity: 'user',
          entityId: user.id,
          action: 'create',
          after: { role: 'organization', organizationId: organization.id },
        },
        db,
      );
      return organization.id;
    });

    return { id: organizationId, status: 'pending' };
  }
}
