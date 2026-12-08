import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { TransactionRunner } from '../prisma/transaction-runner.js';
import {
  type OrganizationRegisteredResponse,
  type OrganizationTypeName,
  organizationTypes,
  type PublicOrganization,
  type PublicOrganizationsResponse,
  type RegisterOrganizationInput,
} from './organizations.contracts.js';
import {
  loginExists,
  organizationBinExists,
  organizationNotFound,
} from './organizations.errors.js';
import { OrganizationsRepository, type PublicOrganizationRow } from './organizations.repository.js';

/** organizations.type is a plain varchar: a value outside the known list is shown as `other`. */
function toOrganizationType(value: string): OrganizationTypeName {
  return organizationTypes.find((type) => type === value) ?? 'other';
}

function toPublicOrganization(row: PublicOrganizationRow): PublicOrganization {
  return {
    id: row.id,
    name: row.name,
    type: toOrganizationType(row.type),
    contact: row.contact,
    createdAt: row.createdAt.toISOString(),
    events: row.events.map((event) => ({
      title: event.title,
      subject: event.subject,
      // eventDate is a DATE column: Prisma gives midnight UTC, so the UTC day is the event day.
      date: event.eventDate.toISOString().slice(0, 10),
      level: event.level,
    })),
  };
}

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

  /** GET /organizations/:id (FE-28). 404 for an unknown or not verified organization. */
  async getPublic(id: string): Promise<PublicOrganization> {
    const row = await this.repository.findVerifiedById(id);
    if (row === null) {
      throw organizationNotFound();
    }
    return toPublicOrganization(row);
  }

  /** GET /organizations (FE-28): verified organizations only, by name. */
  async listPublic(): Promise<PublicOrganizationsResponse> {
    const rows = await this.repository.findVerified();
    return {
      organizations: rows.map((row) => ({
        id: row.id,
        name: row.name,
        type: toOrganizationType(row.type),
      })),
    };
  }
}
