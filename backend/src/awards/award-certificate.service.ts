import { Inject, Injectable } from '@nestjs/common';
import { notSignedIn } from '../auth/auth.errors.js';
import { CLOCK, type Clock } from '../auth/clock.js';
import { ShareLinksService } from '../share-links/share-links.service.js';
import type { CertificateLanguage } from './award-certificate.contracts.js';
import { awardNotFound, awardRevoked } from './awards.errors.js';
import { renderAwardCertificate } from './certificate/certificate-pdf.js';
import { toCertificateView } from './certificate/certificate-view.js';
import { StudentAwardsRepository } from './student-awards.repository.js';

/** The QR link of a PDF lives as long as the longest link a student can choose (FR-14). */
export const CERTIFICATE_LINK_DAYS = 365;

/** The PDF bytes and a file name without IIN or ids. */
export interface AwardCertificate {
  pdf: Buffer;
  fileName: string;
}

// BE-33: a confirmation PDF of one own award, built in memory and never stored.
// Its QR code is an ordinary share link (UC-3) to this one award: only the token hash is stored,
// the audit entry is the usual share_link/create, and the guardian rule of BE-24 applies.
@Injectable()
export class AwardCertificateService {
  constructor(
    private readonly awards: StudentAwardsRepository,
    private readonly shareLinks: ShareLinksService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** GET /me/awards/:id/certificate.pdf. Checks in this order: 404, 409, then 403 from the link. */
  async build(
    userId: string,
    awardId: string,
    lang: CertificateLanguage,
  ): Promise<AwardCertificate> {
    const studentId = await this.awards.findStudentIdByUserId(userId);
    if (studentId === null) {
      throw notSignedIn();
    }
    const award = await this.awards.findCertificateAward(studentId, awardId);
    if (award === null) {
      throw awardNotFound();
    }
    if (award.status === 'revoked') {
      throw awardRevoked();
    }
    const status = award.status;

    const link = await this.shareLinks.create(userId, {
      awardIds: [awardId],
      expiresInDays: CERTIFICATE_LINK_DAYS,
    });
    const view = toCertificateView({ ...award, status }, link.url, this.clock(), lang);
    return {
      pdf: await renderAwardCertificate(view),
      fileName: certificateFileName(award.documentNumber),
    };
  }
}

/** EduPortfolio-<document number>.pdf with only safe ASCII characters, for Content-Disposition. */
export function certificateFileName(documentNumber: string): string {
  const safe = documentNumber
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return safe === '' ? 'EduPortfolio-award.pdf' : `EduPortfolio-${safe}.pdf`;
}
