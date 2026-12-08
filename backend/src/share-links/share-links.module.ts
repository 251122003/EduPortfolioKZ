import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CLOCK, systemClock } from '../auth/clock.js';
import { APP_BASE_URL, loadAppBaseUrl } from './app-base-url.js';
import { MeShareLinksController } from './me-share-links.controller.js';
import { ShareLinksRepository } from './share-links.repository.js';
import { ShareLinksService } from './share-links.service.js';
import { VerificationController } from './verification.controller.js';

// Share links and public verification (UC-3). AuthModule gives the guards and AuditLogRepository.
// loadAppBaseUrl throws on a bad APP_BASE_URL, so the app does not start with it.
@Module({
  imports: [AuthModule],
  controllers: [MeShareLinksController, VerificationController],
  providers: [
    ShareLinksService,
    ShareLinksRepository,
    { provide: CLOCK, useValue: systemClock },
    { provide: APP_BASE_URL, useFactory: () => loadAppBaseUrl() },
  ],
  // The award confirmation PDF (BE-33) makes its QR link through the same service.
  exports: [ShareLinksService],
})
export class ShareLinksModule {}
