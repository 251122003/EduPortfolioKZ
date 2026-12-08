import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CLOCK, systemClock } from '../auth/clock.js';
import { ShareLinksModule } from '../share-links/share-links.module.js';
import { AwardCertificateService } from './award-certificate.service.js';
import { MeAwardsController } from './me-awards.controller.js';
import { StudentAwardsRepository } from './student-awards.repository.js';
import { StudentAwardsService } from './student-awards.service.js';

// Awards as the student sees them (FR-12) and the confirmation PDF (BE-33).
// AuthModule gives SessionGuard and RolesGuard; ShareLinksModule gives the QR link.
@Module({
  imports: [AuthModule, ShareLinksModule],
  controllers: [MeAwardsController],
  providers: [
    StudentAwardsService,
    StudentAwardsRepository,
    AwardCertificateService,
    { provide: CLOCK, useValue: systemClock },
  ],
})
export class AwardsModule {}
