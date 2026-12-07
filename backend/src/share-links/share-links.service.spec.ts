import { HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuditLogRepository } from '../auth/repositories/audit-log.repository.js';
import { IdentityCrypto } from '../common/identity/identity-crypto.js';
import { iinCheckDigit } from '../common/identity/iin.js';
import type { DbClient, TransactionRunner } from '../prisma/transaction-runner.js';
import type { ShareLinksRepository, VerificationRow } from './share-links.repository.js';
import { ShareLinksService } from './share-links.service.js';
import { hashShareToken } from './share-token.js';

const db = {} as DbClient;
const NOW = new Date('2026-12-07T10:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const crypto = new IdentityCrypto(randomBytes(32).toString('hex'), randomBytes(32).toString('hex'));

/** A valid synthetic IIN for a birth date YYMMDD of the 2000s. */
function iinBornOn(birth: string): string {
  for (let serial = 0; ; serial += 1) {
    const first11 = `${birth}5${serial.toString().padStart(4, '0')}`;
    const check = iinCheckDigit(first11);
    if (check !== null) {
      return `${first11}${check}`;
    }
  }
}

const ADULT_IIN = iinBornOn('070101'); // 19 on NOW
const MINOR_IIN = iinBornOn('100101'); // 16 on NOW

async function failure(promise: Promise<unknown>): Promise<{ status: number; code: unknown }> {
  const error = await promise.then(
    () => {
      throw new Error('Expected the call to fail');
    },
    (e: unknown) => e,
  );
  if (!(error instanceof HttpException)) {
    throw error;
  }
  return { status: error.getStatus(), code: (error.getResponse() as { code?: unknown }).code };
}

function award(overrides: Partial<VerificationRow['awards'][number]['award']> = {}) {
  return {
    award: {
      studentId: 'student-1',
      type: 'diploma' as const,
      place: 1,
      documentNumber: 'DOC-1',
      status: 'active' as const,
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
      event: {
        title: 'Olympiad',
        subject: 'mathematics',
        eventDate: new Date('2026-10-15'),
        level: 'regional' as const,
        organization: { name: 'Center', status: 'verified' as const },
      },
      ...overrides,
    },
  };
}

function verificationRow(overrides: Partial<VerificationRow> = {}): VerificationRow {
  return {
    studentId: 'student-1',
    expiresAt: new Date(NOW.getTime() + DAY_MS),
    revokedAt: null,
    student: { fullName: 'Сейтқали Аружан' },
    awards: [award()],
    ...overrides,
  };
}

describe('ShareLinksService', () => {
  const repository = {
    findStudentIdByUserId: vi.fn(),
    findGuardianConsent: vi.fn(),
    findShareableAwardIds: vi.fn(),
    createLink: vi.fn(),
    listLinks: vi.fn(),
    findOwnLink: vi.fn(),
    revoke: vi.fn(),
    findByTokenHash: vi.fn(),
  };
  const audit = { record: vi.fn() };
  const transactions = {
    run: vi.fn((work: (client: DbClient) => Promise<unknown>) => work(db)),
  };
  const service = new ShareLinksService(
    repository as unknown as ShareLinksRepository,
    audit as unknown as AuditLogRepository,
    transactions as unknown as TransactionRunner,
    crypto,
    () => NOW,
    'https://edu.example.kz',
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.findStudentIdByUserId.mockResolvedValue('student-1');
    repository.findGuardianConsent.mockResolvedValue({
      guardianConsentAt: null,
      iinEncrypted: crypto.encrypt(ADULT_IIN),
    });
    repository.findShareableAwardIds.mockResolvedValue(['award-1', 'award-2']);
    repository.createLink.mockImplementation((data: { expiresAt: Date }) =>
      Promise.resolve({ id: 'link-1', expiresAt: data.expiresAt }),
    );
    repository.revoke.mockResolvedValue(true);
  });

  describe('create', () => {
    it('stores only the token hash and returns the token once inside the url', async () => {
      const result = await service.create('user-1', {
        awardIds: ['award-1', 'award-2'],
        expiresInDays: 7,
      });

      const match = /^https:\/\/edu\.example\.kz\/v\/([A-Za-z0-9_-]{43})$/.exec(result.url);
      expect(match).not.toBeNull();
      const token = match?.[1] ?? '';
      const data = repository.createLink.mock.calls[0][0] as Record<string, unknown>;
      expect(data).toEqual({
        studentId: 'student-1',
        tokenHash: hashShareToken(token),
        expiresAt: new Date(NOW.getTime() + 7 * DAY_MS),
        awardIds: ['award-1', 'award-2'],
      });
      expect(result).toEqual({
        id: 'link-1',
        url: result.url,
        expiresAt: '2026-12-14T10:00:00.000Z',
      });
      expect(repository.findShareableAwardIds).toHaveBeenCalledWith(
        'student-1',
        ['award-1', 'award-2'],
        db,
      );

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'user-1',
          entity: 'share_link',
          entityId: 'link-1',
          action: 'create',
        }),
        db,
      );
      const logged = JSON.stringify(audit.record.mock.calls);
      expect(logged).not.toContain(token);
      expect(logged).not.toContain(hashShareToken(token));
    });

    it('answers 422 AWARDS_NOT_SHAREABLE when an award is foreign, unknown or revoked', async () => {
      repository.findShareableAwardIds.mockResolvedValue(['award-1']);
      await expect(
        failure(service.create('user-1', { awardIds: ['award-1', 'award-x'], expiresInDays: 30 })),
      ).resolves.toEqual({ status: 422, code: 'AWARDS_NOT_SHAREABLE' });
      expect(repository.createLink).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('treats a student account without a student record as signed out', async () => {
      repository.findStudentIdByUserId.mockResolvedValue(null);
      await expect(
        failure(service.create('user-1', { awardIds: ['award-1'], expiresInDays: 30 })),
      ).resolves.toEqual({ status: 401, code: 'UNAUTHORIZED' });
    });

    describe('guardian consent (FR-11)', () => {
      const input = { awardIds: ['award-1', 'award-2'], expiresInDays: 30 };

      it('refuses a minor without consent with 403 and writes nothing', async () => {
        repository.findGuardianConsent.mockResolvedValue({
          guardianConsentAt: null,
          iinEncrypted: crypto.encrypt(MINOR_IIN),
        });

        await expect(failure(service.create('user-1', input))).resolves.toEqual({
          status: 403,
          code: 'GUARDIAN_CONSENT_REQUIRED',
        });
        expect(repository.findGuardianConsent).toHaveBeenCalledWith('student-1');
        expect(transactions.run).not.toHaveBeenCalled();
        expect(repository.findShareableAwardIds).not.toHaveBeenCalled();
        expect(repository.createLink).not.toHaveBeenCalled();
        expect(audit.record).not.toHaveBeenCalled();
      });

      it('lets a minor with consent share without decrypting the IIN', async () => {
        repository.findGuardianConsent.mockResolvedValue({
          guardianConsentAt: new Date('2026-11-01T00:00:00.000Z'),
          iinEncrypted: crypto.encrypt(MINOR_IIN),
        });
        const decrypt = vi.spyOn(crypto, 'decrypt');

        await expect(service.create('user-1', input)).resolves.toMatchObject({ id: 'link-1' });
        expect(decrypt).not.toHaveBeenCalled();
        decrypt.mockRestore();
        expect(repository.createLink).toHaveBeenCalledTimes(1);
      });

      it('lets an adult without consent share', async () => {
        await expect(service.create('user-1', input)).resolves.toMatchObject({ id: 'link-1' });
        expect(repository.createLink).toHaveBeenCalledTimes(1);
        expect(audit.record).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('lists links with their status and without any token', async () => {
    const base = {
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      awards: [{ awardId: 'award-1' }],
    };
    repository.listLinks.mockResolvedValue([
      { ...base, id: 'a', expiresAt: new Date(NOW.getTime() + DAY_MS), revokedAt: null },
      { ...base, id: 'e', expiresAt: NOW, revokedAt: null },
      {
        ...base,
        id: 'r',
        expiresAt: new Date(NOW.getTime() + DAY_MS),
        revokedAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    ]);

    const { links } = await service.list('user-1');
    expect(links.map((link) => [link.id, link.status])).toEqual([
      ['a', 'active'],
      ['e', 'expired'],
      ['r', 'revoked'],
    ]);
    expect(links[2]).toEqual({
      id: 'r',
      status: 'revoked',
      awardIds: ['award-1'],
      createdAt: '2026-12-01T00:00:00.000Z',
      expiresAt: '2026-12-08T10:00:00.000Z',
      revokedAt: '2026-12-02T00:00:00.000Z',
    });
    expect(repository.listLinks).toHaveBeenCalledWith('student-1');
  });

  describe('revoke', () => {
    it('revokes an own active link and writes the audit log', async () => {
      repository.findOwnLink.mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(NOW.getTime() + DAY_MS),
        revokedAt: null,
      });
      await service.revoke('user-1', 'link-1');
      expect(repository.findOwnLink).toHaveBeenCalledWith('student-1', 'link-1', db);
      expect(repository.revoke).toHaveBeenCalledWith('link-1', NOW, db);
      expect(audit.record).toHaveBeenCalledWith(
        {
          actorId: 'user-1',
          entity: 'share_link',
          entityId: 'link-1',
          action: 'revoke',
          before: { revokedAt: null },
          after: { revokedAt: NOW.toISOString() },
        },
        db,
      );
    });

    it.each([
      ['revoked', { expiresAt: new Date(NOW.getTime() + DAY_MS), revokedAt: NOW }],
      ['expired', { expiresAt: NOW, revokedAt: null }],
    ])('changes nothing for a %s link', async (_, state) => {
      repository.findOwnLink.mockResolvedValue({ id: 'link-1', ...state });
      await expect(service.revoke('user-1', 'link-1')).resolves.toBeUndefined();
      expect(repository.revoke).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('writes no audit entry when a parallel request revoked the link first', async () => {
      repository.findOwnLink.mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(NOW.getTime() + DAY_MS),
        revokedAt: null,
      });
      repository.revoke.mockResolvedValue(false);
      await service.revoke('user-1', 'link-1');
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 404 for a link of another student or an unknown link', async () => {
      repository.findOwnLink.mockResolvedValue(null);
      await expect(failure(service.revoke('user-1', 'link-x'))).resolves.toEqual({
        status: 404,
        code: 'NOT_FOUND',
      });
    });
  });

  describe('verify', () => {
    it('looks the link up by the token hash and shows the awards, newest event first', async () => {
      repository.findByTokenHash.mockResolvedValue(
        verificationRow({
          awards: [
            award({ documentNumber: 'OLD', status: 'revoked' }),
            award({
              documentNumber: 'NEW',
              event: {
                title: 'Newer',
                subject: 'physics',
                eventDate: new Date('2026-11-20'),
                level: 'national',
                organization: { name: 'Center', status: 'verified' },
              },
            }),
          ],
        }),
      );

      const result = await service.verify('the-token');

      expect(repository.findByTokenHash).toHaveBeenCalledWith(hashShareToken('the-token'));
      expect(result.studentName).toBe('Сейтқали Аружан');
      expect(result.expiresAt).toBe('2026-12-08T10:00:00.000Z');
      expect(result.awards.map((a) => [a.documentNumber, a.status])).toEqual([
        ['NEW', 'active'],
        ['OLD', 'revoked'],
      ]);
      expect(result.awards[1]).toEqual({
        type: 'diploma',
        place: 1,
        documentNumber: 'OLD',
        status: 'revoked',
        event: { title: 'Olympiad', subject: 'mathematics', date: '2026-10-15', level: 'regional' },
        organization: { name: 'Center', status: 'verified' },
      });
      expect(JSON.stringify(result)).not.toContain('student-1');
    });

    it('hides an award that no longer belongs to the student', async () => {
      repository.findByTokenHash.mockResolvedValue(
        verificationRow({ awards: [award(), award({ studentId: 'student-2' })] }),
      );
      await expect(service.verify('t')).resolves.toMatchObject({ awards: [{}] });
    });

    it('answers 404 for an unknown token', async () => {
      repository.findByTokenHash.mockResolvedValue(null);
      await expect(failure(service.verify('nope'))).resolves.toEqual({
        status: 404,
        code: 'NOT_FOUND',
      });
    });

    it.each([
      ['revoked', { revokedAt: new Date('2026-12-01') }],
      ['expired', { expiresAt: NOW }],
    ])('answers 410 SHARE_LINK_GONE for a %s link', async (_, state) => {
      repository.findByTokenHash.mockResolvedValue(verificationRow(state));
      await expect(failure(service.verify('t'))).resolves.toEqual({
        status: 410,
        code: 'SHARE_LINK_GONE',
      });
    });
  });
});
