import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// End-to-end test of the rules the database enforces by itself (BE-29, FR-18, FR-19, NFR-12),
// against the real database from backend/.env. The statements go straight to PostgreSQL through
// Prisma, bypassing the application, so only the triggers and constraints of the init migration
// can stop them. All data is SYNTHETIC: random hashes and bytes stand in for IIN and phone.
//
// TRUNCATE is not tested: it takes an ACCESS EXCLUSIVE lock, and the e2e files run in parallel
// (see docs/limitations.md).

function syntheticBin(): string {
  return `9${randomInt(0, 100_000_000_000).toString().padStart(11, '0')}`;
}

/** Thrown when a statement that should fail succeeds, so the transaction rolls it back. */
class Rollback extends Error {}

describe('Rules enforced by the database (e2e)', () => {
  const prisma = new PrismaService();
  const run = randomUUID().slice(0, 8);
  const documentNumber = `DOC-DB-${run}`;

  let orgA: { id: string; userId: string; firstEventId: string; secondEventId: string };
  let orgB: { id: string; userId: string; eventId: string };
  let studentId: string;
  let awardId: string;
  let auditId: string;

  async function createOrganization(label: string): Promise<{ id: string; userId: string }> {
    const organization = await prisma.organization.create({
      data: {
        name: `E2E DB Org ${label} ${run}`,
        bin: syntheticBin(),
        type: 'education_center',
        status: 'verified',
        contact: 'e2e@db-constraints.test',
      },
    });
    const user = await prisma.user.create({
      data: {
        role: 'organization',
        login: `e2e-db-${label}-${run}@eduportfolio.test`,
        passwordHash: 'not-a-real-hash',
        organizationId: organization.id,
      },
    });
    return { id: organization.id, userId: user.id };
  }

  async function createEvent(organizationId: string, title: string): Promise<string> {
    const event = await prisma.event.create({
      data: {
        organizationId,
        title: `${title} ${run}`,
        eventDate: new Date('2026-10-15'),
        level: 'regional',
        subject: 'mathematics',
      },
    });
    return event.id;
  }

  /**
   * Runs one statement in a transaction and expects the database to reject it. If the database
   * accepted it (a missing trigger or constraint), the transaction is rolled back, so the
   * development database is not changed, and the test fails on the Rollback error.
   */
  async function expectDbError(sql: Prisma.Sql, pattern: RegExp): Promise<void> {
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw(sql);
        throw new Rollback('The database accepted the statement; it was rolled back');
      }),
    ).rejects.toThrow(pattern);
  }

  beforeAll(async () => {
    await prisma.$connect();

    const a = await createOrganization('a');
    orgA = {
      ...a,
      firstEventId: await createEvent(a.id, 'DB Olympiad A1'),
      secondEventId: await createEvent(a.id, 'DB Olympiad A2'),
    };
    const b = await createOrganization('b');
    orgB = { ...b, eventId: await createEvent(b.id, 'DB Olympiad B') };

    const student = await prisma.student.create({
      data: {
        iinHash: randomBytes(32).toString('hex'),
        iinEncrypted: randomBytes(16),
        phoneHash: randomBytes(32).toString('hex'),
        phoneEncrypted: randomBytes(16),
        fullName: 'Дерекқорова Сынақ',
      },
    });
    studentId = student.id;

    const award = await prisma.award.create({
      data: {
        organizationId: orgA.id,
        eventId: orgA.firstEventId,
        studentId,
        place: 1,
        type: 'diploma',
        documentNumber,
        createdBy: orgA.userId,
      },
    });
    awardId = award.id;

    const audit = await prisma.auditLog.create({
      data: {
        actorId: orgA.userId,
        entity: 'db_constraints_test',
        entityId: randomUUID(),
        action: 'create',
        after: { run },
      },
    });
    auditId = audit.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('audit_log is append-only (FR-18)', () => {
    it('rejects UPDATE of an audit row and keeps the row unchanged', async () => {
      const before = await prisma.auditLog.findUniqueOrThrow({ where: { id: auditId } });

      await expectDbError(
        Prisma.sql`UPDATE audit_log SET action = 'tampered' WHERE id = ${auditId}::uuid`,
        /UPDATE on table audit_log is not allowed/,
      );

      expect(await prisma.auditLog.findUniqueOrThrow({ where: { id: auditId } })).toEqual(before);
    });

    it('rejects DELETE of an audit row and keeps the row', async () => {
      await expectDbError(
        Prisma.sql`DELETE FROM audit_log WHERE id = ${auditId}::uuid`,
        /DELETE on table audit_log is not allowed/,
      );

      expect(await prisma.auditLog.count({ where: { id: auditId } })).toBe(1);
    });
  });

  describe('awards are never deleted (FR-19)', () => {
    it('rejects DELETE of an award and keeps the award', async () => {
      await expectDbError(
        Prisma.sql`DELETE FROM awards WHERE id = ${awardId}::uuid`,
        /DELETE on table awards is not allowed/,
      );

      const stored = await prisma.award.findUniqueOrThrow({ where: { id: awardId } });
      expect(stored.documentNumber).toBe(documentNumber);
      expect(stored.status).toBe('active');
    });
  });

  describe('document number is unique per organization (FR-4, NFR-12)', () => {
    it('rejects the same number in another event of the same organization', async () => {
      const duplicate = prisma.award.create({
        data: {
          organizationId: orgA.id,
          eventId: orgA.secondEventId,
          studentId,
          place: 2,
          type: 'diploma',
          documentNumber,
          createdBy: orgA.userId,
        },
      });

      const error: unknown = await duplicate.then(
        () => null,
        (rejection: unknown) => rejection,
      );
      expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
      expect((error as Prisma.PrismaClientKnownRequestError).code).toBe('P2002');
    });

    it('allows the same number in another organization', async () => {
      const other = await prisma.award.create({
        data: {
          organizationId: orgB.id,
          eventId: orgB.eventId,
          studentId,
          place: 1,
          type: 'certificate',
          documentNumber,
          createdBy: orgB.userId,
        },
      });

      expect(other.documentNumber).toBe(documentNumber);
      expect(await prisma.award.count({ where: { documentNumber } })).toBe(2);
    });
  });

  describe('BIN has exactly 12 digits (NFR-12)', () => {
    function insertOrganization(bin: string): Prisma.Sql {
      return Prisma.sql`
        INSERT INTO organizations (name, bin, type, contact)
        VALUES (${`E2E DB Bad BIN ${run}`}, ${bin}, 'school', 'e2e@db-constraints.test')`;
    }

    it.each([
      ['11 digits', '12345678901'],
      ['a letter', '12345678901A'],
      ['no digits', 'ABCDEFGHIJKL'],
    ])('rejects a BIN with %s through the CHECK constraint', async (_case, bin) => {
      await expectDbError(insertOrganization(bin), /organizations_bin_format/);
    });

    it('rejects a 13-digit BIN through the column type', async () => {
      // SQLSTATE 22001 string_data_right_truncation; the message text depends on the server locale.
      await expectDbError(insertOrganization('1234567890123'), /Code: `22001`/);
    });

    it('stores no organization with a bad BIN', async () => {
      expect(await prisma.organization.count({ where: { name: `E2E DB Bad BIN ${run}` } })).toBe(0);
    });
  });
});
