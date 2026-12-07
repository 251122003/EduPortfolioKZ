import { Injectable } from '@nestjs/common';
import { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { StudentRepository } from '../auth/repositories/student.repository.js';
import { IdentityCrypto, normalizeName } from '../common/identity/identity-crypto.js';
import type { DbClient } from '../prisma/transaction-runner.js';
import { participantDataMismatch } from './organization-awards.errors.js';

/** A participant as an organization enters it: IIN and phone already normalized by Zod. */
export interface ParticipantInput {
  iin: string;
  fullName: string;
  phone: string;
}

/** What is known about a participant's IIN before anything is written. */
export type ParticipantLookup = { kind: 'new' } | { kind: 'existing'; studentId: string };

// UC-2 steps 3-4 (award creation) and UC-4 change of IIN (BE-26) attach an award to a student by
// IIN hash. Audit entries never contain IIN, phone or full name.
@Injectable()
export class ParticipantResolver {
  constructor(
    private readonly students: StudentRepository,
    private readonly audit: AuditLogRepository,
    private readonly crypto: IdentityCrypto,
  ) {}

  /**
   * Looks the student up by IIN hash without writing anything. A known IIN with another name or
   * phone is refused (UC-2 A4, 409 PARTICIPANT_DATA_MISMATCH).
   */
  async lookup(input: ParticipantInput, db: DbClient): Promise<ParticipantLookup> {
    const existing = await this.students.findByIinHash(this.crypto.hash('iin', input.iin), db);
    if (existing === null) {
      return { kind: 'new' };
    }
    const sameParticipant =
      existing.phoneHash === this.crypto.hash('phone', input.phone) &&
      normalizeName(existing.fullName) === normalizeName(input.fullName);
    if (!sameParticipant) {
      throw participantDataMismatch();
    }
    return { kind: 'existing', studentId: existing.id };
  }

  /**
   * Finds the student by IIN hash, or creates an `unclaimed` record that the student claims at
   * registration, with its audit entry. Returns the student id.
   */
  async findOrCreate(actorId: string, input: ParticipantInput, db: DbClient): Promise<string> {
    const found = await this.lookup(input, db);
    if (found.kind === 'existing') {
      return found.studentId;
    }

    const created = await this.students.createUnclaimed(
      {
        iinHash: this.crypto.hash('iin', input.iin),
        iinEncrypted: this.crypto.encrypt(input.iin),
        phoneHash: this.crypto.hash('phone', input.phone),
        phoneEncrypted: this.crypto.encrypt(input.phone),
        fullName: input.fullName,
      },
      db,
    );
    await this.audit.record(
      {
        actorId,
        entity: 'student',
        entityId: created.id,
        action: 'create',
        after: { status: 'unclaimed' },
      },
      db,
    );
    return created.id;
  }
}
