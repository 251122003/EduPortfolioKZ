import { StreamableFile } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { ROLES_KEY } from '../auth/session/roles.decorator.js';
import { RolesGuard } from '../auth/session/roles.guard.js';
import { SessionGuard } from '../auth/session/session.guard.js';
import type { AwardCertificateService } from './award-certificate.service.js';
import { MeAwardsController } from './me-awards.controller.js';
import type { StudentAwardsService } from './student-awards.service.js';

describe('MeAwardsController', () => {
  const studentAwards = {
    listForUser: vi.fn().mockResolvedValue({ awards: [] }),
  };
  const certificates = {
    build: vi.fn().mockResolvedValue({
      pdf: Buffer.from('%PDF-1.3 test'),
      fileName: 'EduPortfolio-DOC-1.pdf',
    }),
  };
  const controller = new MeAwardsController(
    studentAwards as unknown as StudentAwardsService,
    certificates as unknown as AwardCertificateService,
  );
  const student = { userId: 'user-1', role: 'student' } as const;

  it('lists the awards of the signed-in user', async () => {
    await expect(controller.awards(student)).resolves.toEqual({
      awards: [],
    });
    expect(studentAwards.listForUser).toHaveBeenCalledWith('user-1');
  });

  it('returns the certificate as an attached PDF file', async () => {
    const file = await controller.certificate(student, { id: 'award-1' }, { lang: 'kk' });

    expect(certificates.build).toHaveBeenCalledWith('user-1', 'award-1', 'kk');
    expect(file).toBeInstanceOf(StreamableFile);
    expect(file.getHeaders()).toEqual({
      type: 'application/pdf',
      disposition: 'attachment; filename="EduPortfolio-DOC-1.pdf"',
      length: 13,
    });
  });

  it('is protected by SessionGuard and RolesGuard and open only to students', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, MeAwardsController)).toEqual([
      SessionGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, MeAwardsController)).toEqual(['student']);
  });
});
