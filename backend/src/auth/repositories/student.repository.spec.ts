import type { DbClient } from '../../prisma/transaction-runner.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { type GuardianConsentRecord, StudentRepository } from './student.repository.js';

// Only the guardian consent columns (FR-11): which data reaches Prisma.
describe('StudentRepository guardian consent', () => {
  const student = { create: vi.fn(), update: vi.fn() };
  const db = { student } as unknown as DbClient;
  const repository = new StudentRepository({} as PrismaService);

  const guardian: GuardianConsentRecord = {
    fullNameEncrypted: new Uint8Array([1, 2, 3]),
    relation: 'mother',
    consentAt: new Date('2026-11-16T10:00:00Z'),
  };
  const newStudent = {
    userId: 'user-1',
    iinHash: 'i'.repeat(64),
    iinEncrypted: new Uint8Array([4]),
    phoneHash: 'p'.repeat(64),
    phoneEncrypted: new Uint8Array([5]),
    fullName: 'Сейтқали Аружан',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes the guardian consent when a minor claims a record', async () => {
    await repository.claim('student-1', 'user-1', guardian, db);
    expect(student.update).toHaveBeenCalledWith({
      where: { id: 'student-1' },
      data: {
        userId: 'user-1',
        status: 'claimed',
        guardianConsentAt: guardian.consentAt,
        guardianRelation: 'mother',
        guardianFullNameEncrypted: guardian.fullNameEncrypted,
      },
    });
  });

  it('leaves the guardian columns alone when an adult claims a record', async () => {
    await repository.claim('student-1', 'user-1', null, db);
    expect(student.update).toHaveBeenCalledWith({
      where: { id: 'student-1' },
      data: { userId: 'user-1', status: 'claimed' },
    });
  });

  it('creates a claimed profile with or without guardian consent', async () => {
    await repository.createClaimed(newStudent, guardian, db);
    expect(student.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ status: 'claimed', guardianRelation: 'mother' }) as unknown,
    });

    await repository.createClaimed(newStudent, null, db);
    expect(student.create).toHaveBeenLastCalledWith({
      data: { ...newStudent, status: 'claimed' },
    });
  });
});
