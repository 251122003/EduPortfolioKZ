import { HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import type { StudentRepository } from '../auth/repositories/student.repository.js';
import { IdentityCrypto } from '../common/identity/identity-crypto.js';
import type { DbClient } from '../prisma/transaction-runner.js';
import { ParticipantResolver } from './participant-resolver.js';

const crypto = new IdentityCrypto(randomBytes(32).toString('hex'), randomBytes(32).toString('hex'));
const db = {} as DbClient;

// Synthetic data: the IIN has a valid check digit but belongs to nobody.
const participant = { iin: '080315600016', fullName: 'Сейтқали Аружан', phone: '+77010000001' };

describe('ParticipantResolver', () => {
  const students = { findByIinHash: vi.fn(), createUnclaimed: vi.fn() };
  const audit = { record: vi.fn() };
  const resolver = new ParticipantResolver(
    students as unknown as StudentRepository,
    audit as unknown as AuditLogRepository,
    crypto,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    students.findByIinHash.mockResolvedValue(null);
    students.createUnclaimed.mockResolvedValue({ id: 'student-new' });
  });

  it('reports a new IIN without writing anything', async () => {
    await expect(resolver.lookup(participant, db)).resolves.toEqual({ kind: 'new' });
    expect(students.findByIinHash).toHaveBeenCalledWith(crypto.hash('iin', participant.iin), db);
    expect(students.createUnclaimed).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('finds an existing student when the normalized name and the phone match', async () => {
    students.findByIinHash.mockResolvedValue({
      id: 'student-1',
      fullName: '  СЕЙТҚАЛИ   аружан ',
      phoneHash: crypto.hash('phone', participant.phone),
    });
    await expect(resolver.findOrCreate('user-1', participant, db)).resolves.toBe('student-1');
    expect(students.createUnclaimed).not.toHaveBeenCalled();
  });

  it('refuses a known IIN with another phone (409 PARTICIPANT_DATA_MISMATCH)', async () => {
    students.findByIinHash.mockResolvedValue({
      id: 'student-1',
      fullName: participant.fullName,
      phoneHash: crypto.hash('phone', '+77019999999'),
    });
    const error = await resolver.lookup(participant, db).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect((error as HttpException).getResponse()).toMatchObject({
      code: 'PARTICIPANT_DATA_MISMATCH',
    });
  });

  it('creates an unclaimed student with encrypted IIN and phone and an audit entry without them', async () => {
    await expect(resolver.findOrCreate('user-1', participant, db)).resolves.toBe('student-new');
    const data = students.createUnclaimed.mock.calls[0][0] as Record<string, unknown>;
    expect(data.iinHash).toBe(crypto.hash('iin', participant.iin));
    expect(crypto.decrypt(data.iinEncrypted as Uint8Array)).toBe(participant.iin);
    expect(crypto.decrypt(data.phoneEncrypted as Uint8Array)).toBe(participant.phone);
    expect(audit.record).toHaveBeenCalledWith(
      {
        actorId: 'user-1',
        entity: 'student',
        entityId: 'student-new',
        action: 'create',
        after: { status: 'unclaimed' },
      },
      db,
    );
  });
});
